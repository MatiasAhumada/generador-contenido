import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { hashPassword } from "@/server/security/legacy-password";
import { editProviderKeys } from "@/server/services/provider.service";
import { changeShortSetup, shortSetup } from "@/server/services/short-setup.service";
import { createShort, selectAutomaticVoice } from "@/server/services/short.service";
import { createJobInput } from "@/server/domain/job";
import { enqueueJob } from "@/server/services/job.service";
import { claimJob } from "@/server/repository/job.repository";
import { executeJob } from "@/server/worker/queue";
import { findProject, saveProjectFields, saveStepFields } from "@/server/repository/project.repository";
import { snapshot } from "@/server/domain/legacy-json";
import { asJsonObject } from "@/server/domain/json";
import { getProject } from "@/server/services/project.service";
import { assembleVoice, type SpeechContext } from "@/server/pipeline/audio";
import { voiceOptions } from "@/server/pipeline/text";
import { SAMPLE_RATE } from "@/server/providers/cartesia";

test("un guion largo conserva la última frase y amplía el montaje cuando hace falta", { timeout: 60_000 }, async () => {
  const text = "Primero se detectan las dos reservas. Después el barbero revisa la agenda. Por último les ofrece un nuevo horario.";
  const words = text.split(/\s+/);
  const marks = words.map((word, index) => ({ w: word, s: index * 1.7, e: index * 1.7 + 1.2 }));
  const context = { slotSeconds: 30, flexibleDuration: true, voice: voiceOptions.parse({}), signal: new AbortController().signal, fixture: true } as SpeechContext;
  const result = await assembleVoice([{ id: "B001", texto: text }], [{ id: "SB001", blocks: ["B001"], pcm: Buffer.alloc(46 * SAMPLE_RATE * 2), marks, estimated: false }], context);
  assert.ok(Number(result.outputs.duracion) > 30);
  assert.equal((result.outputs.palabras as { w: string }[]).at(-1)?.w, words.at(-1));
  assert.ok((result.outputs.avisos_audio as string[]).some(message => message.includes("amplió")));
});

// Disposable local database, synthetic Cartesia/Codex, and local FFmpeg only.
test("idea de barbería → proyecto → caricatura animada y MP4 sin servicios pagos", { timeout: 300_000 }, async () => {
  const previous = { ...process.env }; const root = await mkdtemp(join(tmpdir(), "delta-auto-short-"));
  const url = new URL(readDatabaseUrl(process.env.DATABASE_URL)); assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  const name = `delta_auto_test_${randomBytes(8).toString("hex")}`; const adminUrl = new URL(url); adminUrl.pathname = "/postgres"; url.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: adminUrl.href }); const schema = new pg.Client({ connectionString: url.href }); let created = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`); created = true; await schema.connect();
    for (const entry of (await readdir("prisma/migrations", { withFileTypes: true })).filter(row => row.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) await schema.query(await readFile(join("prisma/migrations", entry.name, "migration.sql"), "utf8"));
    Object.assign(process.env, { DATABASE_URL: url.href, STUDIO_PROVIDER_MODE: "fixture", STUDIO_MEDIA_ROOT: join(root, "media"), STUDIO_EXPORT_ROOT: join(root, "exports"), STUDIO_DIAGNOSTIC_ROOT: join(root, "diagnostics"), STUDIO_SECRET_KEY: randomBytes(32).toString("base64"), STUDIO_PROVIDER_ACCOUNTS: "{}", STUDIO_FIXTURE_DELAY_MS: "0", R2_ENDPOINT: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "" });
    const d = getPrisma(); const user = await d.user.create({data:{username:"automatic-fixture",passwordHash:await hashPassword("fixture-only"),studio:{create:{}}},include:{studio:true}}); const studio = user.studio!.id;
    await editProviderKeys(studio, { cartesia:"fixture-only" }); await changeShortSetup(studio,{accion:"completar_simulacion"},new AbortController().signal);
    const setup = await shortSetup(studio); assert.equal(setup.listo,true); assert.equal(setup.openrouter,false);
    const idea = "En una barbería dos clientes reservaron el mismo turno y el barbero debe resolverlo";
    const automatic = await selectAutomaticVoice(studio, idea); const manual = await selectAutomaticVoice(studio, idea, {modo:"manual",id:"22222222-2222-4222-8222-222222222222"});
    assert.equal(automatic.voz_nombre,"Micaela"); assert.equal(manual.voz_nombre,"Felipe"); assert.notEqual(manual.modo,automatic.modo);
    const createdShort = await createShort(studio,{idea,duracion:30,estilo:"comic",flujo_idea_v2:true,voz:{modo:"automatica"}});
    const pid=createdShort.proyecto.id; const initial=await findProject(studio,pid); assert.ok(initial); assert.equal(asJsonObject(initial.config).flujo_idea_v2,true); assert.equal(asJsonObject(initial.config).voz_automatica && asJsonObject(asJsonObject(initial.config).voz_automatica).voz_id,automatic.voz_id);
    assert.equal(asJsonObject(initial.config).motor_3d,true);
    // This legacy full-pipeline regression remains 2D; the focused 3D sample tests the new engine without a 30 s render.
    await saveProjectFields(d,initial.id,{config:{...asJsonObject(initial.config),motor_3d:false}});
    assert.equal(initial.steps.find(step=>step.key==="assets")?.params && asJsonObject(initial.steps.find(step=>step.key==="assets")!.params).modo_visual,"automatico");
    const render=initial.steps.find(step=>step.key==="render")!; const renderParams=snapshot({...asJsonObject(render.params),ancho:360,alto:640,fps:12}); await saveStepFields(d,render.id,{params:renderParams.json,paramsExact:renderParams.exact});
    const command=createJobInput.parse({proyecto:pid,tipo:"pipeline",opciones:{selected:["ingesta","brief","guion","voz","revision_audio","assets","callouts","render"],mode:"pendientes"}});
    const started=await enqueueJob(studio,command); const claim=await claimJob(120_000); assert.ok(claim); assert.equal(claim.id,started.trabajo_id);
    await executeJob(claim,{leaseMs:120_000,heartbeatMs:10_000,pollMs:100,fixtureDelayMs:0},new AbortController().signal);
    const finished=await d.job.findUniqueOrThrow({where:{id:claim.id}}); assert.equal(finished.state,"succeeded",`${finished.phase}: ${finished.errorCode} ${finished.message}`);
    const project=await findProject(studio,pid); assert.ok(project); const script=asJsonObject(project.steps.find(step=>step.key==="guion")?.outputs); const assets=asJsonObject(project.steps.find(step=>step.key==="assets")?.outputs); const voice=asJsonObject(project.steps.find(step=>step.key==="voz")?.outputs);
    assert.equal(asJsonObject(script.direccion_automatica).escenas && (asJsonObject(script.direccion_automatica).escenas as unknown[]).length,4);
    assert.equal((assets.escenas as unknown[]).length,4); assert.ok((assets.escenas as {animacion:{elenco:unknown[]}}[]).every(scene=>scene.animacion.elenco.length===3));
    assert.equal(asJsonObject(voice.controles).voz_id,automatic.voz_id); assert.ok(Number(voice.duracion)>=29.99);
    const result=await getProject(studio,pid); assert.equal(result.video.estado,"disponible"); assert.equal((await d.costEvent.count({where:{simulated:false}})),0);
    console.log(`AUTOMATIC_SHORT_OK: project=${pid} scenes=4 voice=${automatic.voz_nombre} duration=${voice.duracion} video=${result.video.estado}`);
  } finally {
    await getPrisma().$disconnect(); await schema.end().catch(()=>{});
    if(created){assert.match(name,/^delta_auto_test_[a-f0-9]{16}$/); await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);}
    await admin.end(); assert.ok(root.startsWith(join(tmpdir(),"delta-auto-short-"))); await rm(root,{recursive:true,force:true});
    for(const key of Object.keys(process.env)) if(!(key in previous)) delete process.env[key]; Object.assign(process.env,previous);
  }
});
