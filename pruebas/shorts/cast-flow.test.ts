import "dotenv/config";
import assert from "node:assert/strict";
import { test, mock } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readdir, readFile, writeFile, rm, mkdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import pg from "pg";
import sharp from "sharp";
import axios from "axios";
import { getPrisma } from "@/lib/prisma";
import { readDatabaseUrl } from "@/server/config/environment";
import { hashPassword } from "@/server/security/legacy-password";
import { editProviderKeys } from "@/server/services/provider.service";
import { changeShortSetup } from "@/server/services/short-setup.service";
import { analyzeCastMember } from "@/server/services/cast-analysis.service";
import { castView, projectCast } from "@/server/services/cast.service";
import { closeJob } from "@/server/repository/job.repository";
import { runStage } from "@/server/pipeline/run-stage";
import { makeCallouts, renderVideo } from "@/server/pipeline/render";
import { assertCurrentCastDirection, directionNarration } from "@/server/pipeline/cast";
import { StageFailure } from "@/server/errors/job-errors";
import { asJsonObject } from "@/server/domain/json";
import { claimJob } from "@/server/repository/job.repository";
import { publishStage } from "@/server/repository/generation.repository";
import { makeMotionAssets } from "@/server/pipeline/motion-assets";
import { draftArtifact } from "@/server/pipeline/artifacts";
import { castScriptFingerprint } from "@/server/pipeline/cast";
import { stampStory } from "@/server/pipeline/story-style";
import { editCast } from "@/server/services/cast.service";
import { videoCapabilities, HYBRID_VIDEO_MODEL } from "@/server/providers/openrouter-video";
import { loadGeneration } from "@/server/repository/generation.repository";
import { findProject } from "@/server/repository/project.repository";
import { executeJob } from "@/server/worker/queue";
import { planJob } from "@/server/services/job.service";
import { createProject, editStep } from "@/server/services/project.service";
import { createJobInput } from "@/server/domain/job";
import { jobPayload } from "@/server/domain/job";
import { resolveHybridDirection } from "@/server/pipeline/hybrid-direction";
import { castFrameInput, makeCastFrame, previewCastFrame, fixtureCastImage } from "@/server/pipeline/cast-frame";
import { generateImage } from "@/server/providers/openrouter";
import { analyzeVisualBytes } from "@/server/providers/reference-analysis";
import { attachCast } from "@/server/pipeline/cast";
import { fixtureHybridDirection } from "@/schemas/hybrid.schema";
import { normalizeReference } from "@/server/services/visual-reference.service";
import { readBlob } from "@/server/storage/media";
import { reserveCostOperation } from "@/server/repository/accounting.repository";
import { hybridSpending, saveHybridReceipt } from "@/server/repository/hybrid.repository";
import { shortPlanResponseSchema } from "@/schemas/short.schema";
import { castHybridResponse } from "@/schemas/hybrid.schema";

// This test uses a disposable local database and only synthetic images. It cannot call a paid provider.
test("Crear/Editar → elenco → Codex simulado → fotograma: dos imágenes reales en el transporte, caché y bloqueo", { timeout: 300_000 }, async () => {
  const previous = { ...process.env }; const typescriptBefore = await readFile("tsconfig.json", "utf8"); const root = await mkdtemp(join(tmpdir(), "delta-cast-test-"));
  const url = new URL(readDatabaseUrl(process.env.DATABASE_URL)); assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  const name = `delta_cast_test_${randomBytes(8).toString("hex")}`; const adminUrl = new URL(url); adminUrl.pathname = "/postgres"; url.pathname = `/${name}`;
  const admin = new pg.Client({ connectionString: adminUrl.href }); const schema = new pg.Client({ connectionString: url.href });
  let server: ChildProcess | undefined; let worker: ChildProcess | undefined; let created = false; const require = createRequire(import.meta.url);
  const base = "http://127.0.0.1:3020"; const settings = { leaseMs: 60_000, heartbeatMs: 10_000, pollMs: 100, fixtureDelayMs: 0 };
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`); created = true; await schema.connect();
    for (const entry of (await readdir("prisma/migrations", { withFileTypes: true })).filter(row => row.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) await schema.query(await readFile(join("prisma/migrations", entry.name, "migration.sql"), "utf8"));
    Object.assign(process.env, { DATABASE_URL: url.href, STUDIO_PROVIDER_MODE: "fixture", STUDIO_MEDIA_ROOT: join(root, "media"), STUDIO_EXPORT_ROOT: join(root, "exports"), STUDIO_DIAGNOSTIC_ROOT: join(root, "diagnostics"), STUDIO_SECRET_KEY: randomBytes(32).toString("base64"), STUDIO_PROVIDER_ACCOUNTS: "{}", STUDIO_FIXTURE_DELAY_MS: "0", R2_ENDPOINT: "", R2_ACCESS_KEY_ID: "", R2_SECRET_ACCESS_KEY: "", R2_BUCKET_NAME: "", R2_PUBLIC_URL: "", STUDIO_NEXT_DIST_DIR: ".next-fixture/cast", STUDIO_ORIGIN: base });
    const d = getPrisma(); const user = await d.user.create({ data: { username: "cast-fixture", passwordHash: await hashPassword("cast-fixture-123"), studio: { create: {} } }, include: { studio: true } }); assert.ok(user.studio); const studio = user.studio.id;
    await editProviderKeys(studio, { cartesia: "fixture-only", openrouter: "fixture-only" }); await changeShortSetup(studio, { accion: "completar_simulacion" }, new AbortController().signal);
    // Any in-process provider call must hit this deterministic adapter. A real network request is a test failure.
    let posted: unknown; let posts = 0;
    const generated = await sharp({ create: { width: 180, height: 320, channels: 3, background: "#ab354b" } }).png().toBuffer();
    mock.method(axios, "post", async (target: string, body: unknown) => { assert.equal(target, "https://openrouter.ai/api/v1/images"); posted = body; posts++; return { status: 200, data: { data: [{ b64_json: generated.toString("base64") }], usage: { cost: "0.034" } } }; });
    let maximumReferences = 2;
    mock.method(axios, "get", async () => ({ data: { id: "bytedance-seed/seedream-5-0-flash", endpoints: [{ provider_tag: "fixture", supported_parameters: { input_references: { min: 0, max: maximumReferences }, resolution: { values: ["1K"] }, aspect_ratio: { values: ["9:16"] } }, pricing: [{ billable: "output_image", unit: "image", cost_usd: "0.018" }, { billable: "input_image", unit: "image", cost_usd: "0.008" }] }] } }));
    const logRoot = join(tmpdir(), "delta-ai-studio-dev"); await mkdir(logRoot, { recursive: true });
    server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3020"], { env: { ...process.env, NODE_ENV: "development" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let logs = ""; server.stdout?.on("data", chunk => { logs = (logs + String(chunk)).slice(-8000); }); server.stderr?.on("data", chunk => { logs = (logs + String(chunk)).slice(-8000); });
    let up = false;
    for (let i = 0; i < 120; i++) { if (server.exitCode !== null) throw new Error(`Fixture server failed: ${logs}`); try { if ((await fetch(`${base}/api/csrf`)).ok) { up = true; break; } } catch {} await wait(500); }
    assert.ok(up, logs);
    let cookie = ""; let csrf = "";
    async function token() { const response = await fetch(`${base}/api/csrf`, { headers: { Cookie: cookie } }); const set = response.headers.getSetCookie(); if (set.length) cookie = set.map(value => value.split(";")[0]).join("; "); csrf = (await response.json()).csrfToken; }
    async function request(path: string, method = "GET", body?: unknown) {
      if (method !== "GET") await token();
      const response = await fetch(base + path, { method, headers: { Cookie: cookie, Origin: base, "Content-Type": "application/json", "x-csrf-token": csrf, "Idempotency-Key": randomUUID() }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      return { response, data: await response.json() };
    }
    await token(); const login = await fetch(`${base}/api/login`, { method: "POST", headers: { Cookie: cookie, Origin: base, "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ username: "cast-fixture", password: "cast-fixture-123" }) }); assert.equal(login.status, 200); cookie = login.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
    const synthetic = async (color: string) => `data:image/png;base64,${(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="192"><rect width="128" height="192" fill="#e9e1cf"/><circle cx="64" cy="48" r="24" fill="${color}"/><rect x="28" y="80" width="72" height="105" fill="${color}"/></svg>`)).png().toBuffer()).toString("base64")}`;
    const setup = await request("/api/shorts/setup", "POST", { accion: "completar_simulacion" }); assert.equal(setup.response.status, 200);
    const ana = await synthetic("#aa1133"); const teo = await synthetic("#1144cc"); const replacement = await synthetic("#22aa66");
    const creation = await request("/api/shorts", "POST", { idea: "Ana, técnica, recibe a Teo, cliente. Ambos revisan un equipo; luego Teo reacciona solo.", duracion: 30, estilo: "3d", movimiento: "hibrido", modelo: "gpt-6-luna", esfuerzo: "medium", elenco: [{ nombre: "Ana", rol: "Técnica", imagen: ana }, { nombre: "Teo", rol: "Cliente", imagen: teo }] }); assert.equal(creation.response.status, 201, JSON.stringify(creation.data)); const pid = creation.data.proyecto.id; const endpoint = `/api/proyectos/${pid}`;
    if (process.env.STUDIO_CAST_INDEPENDENT_TEST === "1") {
      const createdProject = (await findProject(studio, pid))!; const members = await projectCast(studio, pid);
      const scriptStep = createdProject.steps.find(step => step.key === "guion")!;
      await d.stepState.update({ where: { id: scriptStep.id }, data: { outputs: { short_plan: { invalido: true }, bloques: [] } } });
      const invalidVoice = createdProject.steps.find(step => step.key === "voz")!; const invalidBrief = createdProject.steps.find(step => step.key === "brief")!;
      await d.stepState.update({ where: { id: invalidVoice.id }, data: { params: { voz_id: { invalido: true } } } });
      await d.stepState.update({ where: { id: invalidBrief.id }, data: { params: { duracion_objetivo_s: "invalido" } } });
      const badScript = JSON.stringify((await findProject(studio, pid))!.steps);
      const frameJob = await request(`${endpoint}/elenco/fotograma`, "POST", { escena: "S001", accion: "La técnica muestra el componente al cliente y ambos sonríen al reconocerlo.", personajes: members.map(member => member.id) });
      assert.equal(frameJob.response.status, 202, JSON.stringify(frameJob.data)); const independentClaim = await claimJob(settings.leaseMs); assert.ok(independentClaim);
      const loadedPreview = await loadGeneration(independentClaim); assert.equal(loadedPreview.job.usesCodex, false); assert.equal(loadedPreview.job.usesVoice, false); assert.deepEqual(loadedPreview.job.steps, ["assets"]);
      const previewContext = { ...loadedPreview, claim: independentClaim, payload: jobPayload.parse(loadedPreview.job.payload), signal: new AbortController().signal, update: async () => {} };
      let forwarded = 0;
      await previewCastFrame(previewContext, async input => {
        forwarded++; assert.equal(input.references.length, 2); assert.ok(input.prompt.includes("Técnica")); assert.ok(input.prompt.includes("Cliente"));
        for (const [index, bytes] of input.references.entries()) assert.ok(bytes.equals(await readBlob(members[index].referencia.checksum)));
        return fixtureCastImage(input);
      });
      await reserveCostOperation(independentClaim, "over-previous-cap", "0.91", true, { provider: "openrouter", model: "fixture", step: "assets", unit: "S001", characters: 0 });
      await saveHybridReceipt(independentClaim, "over-previous-cap", { costo_confirmado: true }, true, "0.91");
      assert.equal((await hybridSpending(createdProject.id)).tope_usd, null); assert.ok((await hybridSpending(createdProject.id)).comprometido_usd > .60);
      await executeJob(independentClaim, settings, new AbortController().signal); assert.equal(forwarded, 1);
      const result = await request(`/api/trabajos/${independentClaim.id}`); assert.equal(result.data.estado_interno, "succeeded", result.data.mensaje); assert.equal(result.data.resultado.independiente, true); assert.equal(result.data.resultado.referencias.length, 2);
      assert.equal(JSON.stringify((await findProject(studio, pid))!.steps), badScript, "preview cannot mutate or validate the invalid script/voice/render");
      assert.ok((await projectCast(studio, pid)).every(member => member.referencia.estado === "pendiente"), "preview must not invoke Codex analysis");
      console.log("INDEPENDENT_PREVIEW_OK: invalid script, two original references, roles and IDs, no Codex/voice, cost above USD 0.60 accepted.");
      await d.stepState.update({ where: { id: scriptStep.id }, data: { outputs: {} } });
      await d.stepState.update({ where: { id: invalidVoice.id }, data: { params: asJsonObject(invalidVoice.params) } });
      await d.stepState.update({ where: { id: invalidBrief.id }, data: { params: asJsonObject(invalidBrief.params) } });
    }
    const cast = await projectCast(studio, pid); assert.equal(cast.length, 2); assert.notEqual(cast[0].referencia.checksum, cast[1].referencia.checksum);
    for (const member of cast) { const analyzed = await request(`${endpoint}/elenco/analizar`, "POST", { id: member.id }); assert.equal(analyzed.response.status, 200); assert.equal(analyzed.data.referencia.estado, "lista"); }
    const analyzed = await projectCast(studio, pid); assert.notDeepEqual(analyzed[0].referencia.ficha, analyzed[1].referencia.ficha);
    const cached = await analyzeCastMember(studio, pid, cast[0].id, new AbortController().signal); assert.deepEqual(cached.ficha, analyzed[0].referencia.ficha);
    let visualInput: Buffer | undefined;
    await analyzeVisualBytes(studio, { model: "gpt-6-luna", effort: "medium" }, await normalizeReference({ imagen: ana }), new AbortController().signal, false, async (_studio, _choice, _prompt, _signal, _web, _schema, image) => { visualInput = image; return analyzed[0].referencia.ficha; }); assert.ok(visualInput?.equals(await normalizeReference({ imagen: ana })));
    const queued = await request(`${endpoint}/generar`, "POST", { tanda: "guion", modo: "pendientes" }); assert.equal(queued.response.status, 202, JSON.stringify(queued.data)); const scriptClaim = await claimJob(settings.leaseMs); assert.ok(scriptClaim); await executeJob(scriptClaim, settings, new AbortController().signal);
    const scriptJob = await d.job.findUniqueOrThrow({ where: { id: scriptClaim.id } }); assert.equal(scriptJob.state, "succeeded", `${scriptJob.errorCode}: ${scriptJob.message}`); assert.deepEqual(scriptJob.steps, ["ingesta", "brief", "guion"]);
    const project = await findProject(studio, pid); assert.ok(project); const before = JSON.stringify(project.steps.map(step => [step.key, step.activeNumber, step.params, step.outputs]));
    const preview = await request(`${endpoint}/elenco/fotograma`, "POST", { escena: "S001" }); assert.equal(preview.response.status, 202, JSON.stringify(preview.data)); const claim = await claimJob(settings.leaseMs); assert.ok(claim); const loaded = await loadGeneration(claim); assert.deepEqual(loaded.job.steps, ["assets"]); assert.equal(loaded.job.kind, "cast-frame");
    const context = { ...loaded, claim, payload: jobPayload.parse(loaded.job.payload), signal: new AbortController().signal, update: async () => {} };
    const direction = await resolveHybridDirection(context); assert.deepEqual(direction.reparto?.[0].personajes, cast.map(row => row.id)); assert.deepEqual(direction.reparto?.[1].personajes, [cast[1].id]);
    const schemaOutput = shortPlanResponseSchema(castHybridResponse); assert.ok(JSON.stringify(schemaOutput).includes('"reparto"'));
    assert.throws(() => attachCast({ ...fixtureHybridDirection(), reparto: [{ escena: "S001", personajes: ["P_ffffffffffffffff"] }] }, analyzed));
    const inputs = castFrameInput(context, direction, direction.escenas[0]); assert.equal(inputs.members.length, 2); assert.ok(inputs.prompt.includes("Técnica")); assert.ok(inputs.prompt.includes("Cliente"));
    await makeCastFrame(context, direction, direction.escenas[0], generateImage);
    const body = posted as { input_references: { image_url: { url: string } }[]; prompt: string; aspect_ratio: string };
    assert.equal(body.input_references.length, 2); assert.equal(body.aspect_ratio, "9:16");
    for (const [index, ref] of body.input_references.entries()) { const bytes = Buffer.from(ref.image_url.url.split(",")[1], "base64"); const stored = await readBlob(cast[index].referencia.checksum); assert.ok(bytes.equals(stored)); assert.ok(body.prompt.includes(`"imagen":${index + 1},"id":"${cast[index].id}"`)); }
    // A second scene only receives its one assigned character.
    await makeCastFrame(context, direction, direction.escenas[1], generateImage); assert.equal((posted as typeof body).input_references.length, 1); assert.ok((posted as typeof body).prompt.includes(cast[1].id)); assert.ok(!(posted as typeof body).prompt.includes(cast[0].id));
    // Strict live preflight, mocked catalog: max one reference cannot silently send a two-person shot.
    maximumReferences = 1;
    await assert.rejects(makeCastFrame({ ...context, payload: { ...context.payload, providerMode: "live" } }, direction, direction.escenas[0], generateImage), /requiere 2 referencias.*admite 0–1/); assert.equal(posts, 2); assert.match((await castView(studio, pid)).motivo ?? "", /requiere 2 referencias/);
    await executeJob(claim, settings, new AbortController().signal); assert.equal(posts, 2, "the preview must reuse the paid-operation receipt");
    const done = await request(`/api/trabajos/${claim.id}`); assert.equal(done.data.estado_interno, "succeeded"); const imageUrl = done.data.resultado.imagen; assert.ok(imageUrl.startsWith(`/a/${pid}/`)); const media = await fetch(base + imageUrl, { headers: { Cookie: cookie } }); assert.equal(media.status, 200); const meta = await sharp(Buffer.from(await media.arrayBuffer())).metadata(); assert.equal(meta.width, 720); assert.equal(meta.height, 1280);
    assert.equal((await fetch(base + imageUrl)).status, 401); assert.equal(JSON.stringify((await findProject(studio, pid))!.steps.map(step => [step.key, step.activeNumber, step.params, step.outputs])), before, "ephemeral frame must preserve active script/voice/assets/render versions");
    const repeated = await request(`${endpoint}/elenco/fotograma`, "POST", { escena: "S001" }); assert.equal(repeated.response.status, 202);
    const repeatClaim = await claimJob(settings.leaseMs); assert.ok(repeatClaim); await executeJob(repeatClaim, settings, new AbortController().signal); assert.equal(posts, 2, "a new preview job must reuse the project-scoped frame");
    const changed = await request(`${endpoint}/elenco`, "PUT", { id: cast[0].id, nombre: "Ana", rol: "Técnica", imagen: replacement }); assert.equal(changed.response.status, 200); assert.equal(changed.data.elenco.length, 2); assert.equal(changed.data.elenco.find((row: { nombre: string }) => row.nombre === "Ana").id, cast[0].id);
    assert.equal((await d.project.count({ where: { studioId: studio } })), 1); assert.equal((await fetch(base + imageUrl, { headers: { Cookie: cookie } })).status, 200, "previous preview remains available after replacing a cast reference");
    const after = (await findProject(studio, pid))!; for (const key of ["guion", "voz", "render"]) assert.deepEqual(after.steps.find(step => step.key === key), project.steps.find(step => step.key === key)); assert.equal((await castView(studio, pid)).reparto, null);
    assert.equal(await d.costEvent.count({ where: { simulated: false } }), 0); assert.equal(await d.job.count({ where: { usesVoice: true } }), 0); assert.equal(await d.export.count(), 0);
    assert.equal((await hybridSpending(project.id)).tope_usd, null);
    const evidence = { entrada: "/api/shorts → Guion → Material/Elenco/fotograma", personajes: 2, imagenes_enviadas_S001: 2, imagenes_enviadas_S002: 1, dimensiones: [meta.width, meta.height], cargo_real_usd: 0, etapas: scriptJob.steps, preview: ["assets"], mismo_proyecto: true, versiones_conservadas: true, bloqueo_multirreferencia: true };
    console.log(JSON.stringify(evidence));
    if (process.env.STUDIO_CAST_RESUME_TEST === "1") {
      const edit = await request("/api/trabajos", "POST", { proyecto: pid, tipo: "rewrite", opciones: { blocks: ["B001"], note: "Ahora." } }); assert.equal(edit.response.status, 202, JSON.stringify(edit.data));
      const editClaim = await claimJob(settings.leaseMs); assert.ok(editClaim); await executeJob(editClaim, settings, new AbortController().signal);
      const edited = (await findProject(studio, pid))!; const editedScript = asJsonObject(edited.steps.find(step => step.key === "guion")!.outputs);
      assert.ok(editedScript.short_plan, "editing narration must retain the ShortPlan used by images and music");
      assert.ok(directionNarration({ project: edited })[0].texto.endsWith("Ahora."));
      const voice = await request(`${endpoint}/generar`, "POST", { tanda: "voz", modo: "pendientes" }); assert.equal(voice.response.status, 202, JSON.stringify(voice.data));
      const voiceClaim = await claimJob(settings.leaseMs); assert.ok(voiceClaim); await executeJob(voiceClaim, settings, new AbortController().signal);
      const voiceJob = await d.job.findUniqueOrThrow({ where: { id: voiceClaim.id } }); assert.deepEqual(voiceJob.steps, ["voz", "revision_audio"]); assert.equal(voiceJob.state, "succeeded", voiceJob.message);
      // Disposable fixture only: reproduce the actual old-worker state, with pending cast and a legacy generic direction.
      const fixtureProject = (await findProject(studio, pid))!; const fixtureConfig = asJsonObject(fixtureProject.config);
      fixtureConfig.elenco = (fixtureConfig.elenco as unknown as { referencia: { checksum: string; path: string; estado: string } }[]).map(member => ({ ...member, referencia: { checksum: member.referencia.checksum, path: member.referencia.path, estado: "pendiente" } })); fixtureConfig.direccion_elenco = null;
      await d.project.update({ where: { id: fixtureProject.id }, data: { config: fixtureConfig } });
      const old = asJsonObject(editedScript.direccion_hibrida ?? {}); delete old.elenco; delete old.reparto; delete old.guion_huella;
      await d.stepState.update({ where: { id: fixtureProject.steps.find(step => step.key === "guion")!.id }, data: { outputs: { ...editedScript, direccion_hibrida: old } } });
      const resumed = await request(`${endpoint}/generar`, "POST", { tanda: "imagenes", modo: "pendientes" }); assert.equal(resumed.response.status, 202, JSON.stringify(resumed.data));
      const resumedClaim = await claimJob(settings.leaseMs); assert.ok(resumedClaim); const data = await loadGeneration(resumedClaim); assert.deepEqual(data.job.steps, ["assets"]);
      const resumedContext = { ...data, claim: resumedClaim, payload: jobPayload.parse(data.job.payload), signal: new AbortController().signal, update: async () => {} };
      await assert.rejects(makeCallouts(resumedContext), /faltan escenas|análisis o reparto/);
      await assert.rejects(renderVideo(resumedContext), /faltan escenas|análisis o reparto/);
      const reconstructed = await resolveHybridDirection(resumedContext);
      assert.ok(reconstructed.elenco?.every(member => member.referencia.estado === "lista")); assert.deepEqual(new Set(reconstructed.reparto![0].personajes), new Set(cast.map(member => member.id)));
      assert.doesNotThrow(() => assertCurrentCastDirection(resumedContext, reconstructed));
      assert.throws(() => assertCurrentCastDirection({ project: { ...resumedContext.project, steps: resumedContext.project.steps.map(step => step.key === "guion" ? { ...step, params: { ...asJsonObject(step.params), bloques: [{ id: "B001", texto: "Otra narración diferente" }] } } : step) } }, reconstructed));
      const previousPosts = posts; await makeCastFrame(resumedContext, reconstructed, reconstructed.escenas[0], generateImage); assert.equal(posts, previousPosts + 1); assert.equal((posted as typeof body).input_references.length, 2);
      const fresh = (await findProject(studio, pid))!;
      const livePreflight = { ...resumedContext, project: fresh, payload: { ...resumedContext.payload, providerMode: "live" as const } };
      await assert.rejects(runStage(livePreflight, "assets"), /requiere 2 referencias.*admite 0–1/); assert.equal(posts, previousPosts + 1, "resume must block before sending images or videos");
      const staleContext = { ...resumedContext, project: { ...fresh, config: { ...asJsonObject(fresh.config), elenco: [] } } };
      await assert.rejects(makeCallouts(staleContext), /elenco cargado.*desactualizado/);
      await closeJob(resumedClaim, new StageFailure("FIXTURE_STOP", "Ensayo detenido tras un fotograma; sin clips ni exportación."));
      const final = (await findProject(studio, pid))!;
      assert.deepEqual(final.steps.find(step => step.key === "voz"), fixtureProject.steps.find(step => step.key === "voz"));
      assert.deepEqual(final.steps.find(step => step.key === "render"), fixtureProject.steps.find(step => step.key === "render"));
      assert.equal(await d.costEvent.count({ where: { simulated: false } }), 0); assert.equal(await d.export.count(), 0);
      await editStep(studio, pid, "brief", { params: { instrucciones: "Cambio editorial sin modificar la narración aprobada." } });
      const continuation = await planJob(studio, createJobInput.parse({ proyecto: pid, opciones: { selected: ["render"], mode: "pendientes" } }));
      assert.ok(!continuation.pasos.includes("guion") && !continuation.pasos.includes("voz"), JSON.stringify(continuation.pasos));
      console.log("CAST_RESUME_OK: Guion → edición de narración → Voz fixture aislada → Imágenes; análisis y reparto reconstruidos; genéricos, snapshot viejo y catálogo de una referencia bloqueados; misma voz y render conservados.");
    }
    if (process.env.STUDIO_DYNAMIC_STORY_TEST === "1") {
      assert.equal((await request(`${endpoint}/historia`)).data.preset_narrativo, "historia_dinamica", "new shorts default to the narrative preset");
      const legacy = await createProject(studio, { nombre: "Proyecto previo sin preset", material: "Un proyecto anterior a Historia dinámica para comprobar compatibilidad.", formato: "vertical", duracion_objetivo_s: 30, modelo: "gpt-6-luna", esfuerzo: "medium", config: { shorts: { version: 1, duration: 30, style: "editorial" }, modo_visual: "hibrido" } });
      assert.equal((await request(`/api/proyectos/${legacy.proyecto.id}/historia`)).data.preset_narrativo, "clasico");
      const priorStoryProject = (await findProject(studio, pid))!; const priorVoice = priorStoryProject.steps.find(step => step.key === "voz"); const priorScript = priorStoryProject.steps.find(step => step.key === "guion");
      assert.equal((await request(`${endpoint}/historia`, "PUT", { preset_narrativo: "clasico" })).response.status, 200);
      assert.equal((await request(`${endpoint}/historia`, "PUT", { preset_narrativo: "historia_dinamica" })).response.status, 200);
      assert.deepEqual((await findProject(studio, pid))!.steps.find(step => step.key === "voz"), priorVoice); assert.deepEqual((await findProject(studio, pid))!.steps.find(step => step.key === "guion"), priorScript);
      const savedCast = await projectCast(studio, pid);
      for (const [i, member] of savedCast.entries()) await editCast(studio, pid, { id: member.id, nombre: i ? "Mica" : "Tomi", rol: i ? "Clienta que busca su celular" : "Técnico del taller", imagen: i ? teo : ana });
      const roster = await projectCast(studio, pid); for (const member of roster) await analyzeCastMember(studio, pid, member.id, new AbortController().signal);
      const storyProject = (await findProject(studio, pid))!;
      const actions = ["Dos celulares indistinguibles abren el plano en 0–2 s; Mica señala y Tomi duda.", "Tomi abre la ficha digital y busca a Mica; el resultado aparece como gráfico editable.", "La ficha muestra un número de serie; Tomi lo compara con el celular de Mica.", "La coincidencia confirma visualmente el teléfono de Mica, antes de explicarlo.", "Tomi entrega el teléfono correcto; Mica lo reconoce y se relaja.", "El problema queda resuelto a la vista; sin CTA comercial."];
      let fixtureDirection = fixtureHybridDirection(2); fixtureDirection = { ...fixtureDirection, continuidad: { personaje: "Tomi y Mica, con identidades separadas de sus referencias.", utileria: "Dos celulares indistinguibles, ficha digital y número de serie consistente.", estilo: "Ilustración 3D con referencias de los dos actores." }, escenas: fixtureDirection.escenas.map((shot, i) => ({ ...shot, titulo: ["¿Cuál es el tuyo?", "Buscar ficha", "Número de serie", "Coincide", "Tu teléfono", "Resuelto"][i], mensaje: ["Dos iguales", "Buscar: Mica", "Ficha: SN-472 · Equipo: SN-472", "Es el de Mica", "", ""][i], accion_central: actions[i], anticipacion: "Preparar la acción en el taller.", reaccion: "La reacción hace visible el resultado." })), historia: { gancho_0_2s: actions[0], problema_sin_sonido: "Dos celulares iguales impiden reconocer el de Mica.", cortes_con_intencion: "Duda → búsqueda visible → coincidencia del número de serie.", resolucion_visible: actions[3], cta_comercial: false } };
      fixtureDirection = { ...stampStory(attachCast(fixtureDirection, await projectCast(studio, pid), true), storyProject.config, true), guion_huella: castScriptFingerprint({ project: storyProject }) };
      const scriptState = storyProject.steps.find(step => step.key === "guion")!;
      await d.stepState.update({ where: { id: scriptState.id }, data: { outputs: { ...asJsonObject(scriptState.outputs), direccion_hibrida: asJsonObject(fixtureDirection) } } });
      const model = { id: HYBRID_VIDEO_MODEL, canonical_slug: "fixture", supported_durations: [5], supported_resolutions: ["720p"], supported_aspect_ratios: ["9:16"], supported_frame_images: [], pricing_skus: {} };
      const capabilities = videoCapabilities({ data: [model] }, { data: { id: HYBRID_VIDEO_MODEL, architecture: { output_modalities: ["video"] }, endpoints: [{ tag: "fixture" }] } }); assert.match(capabilities.reason, /primer fotograma/);
      const begin = await request(`${endpoint}/generar`, "POST", { pasos: ["assets"], modo: "pendientes" }); assert.equal(begin.response.status, 202, JSON.stringify(begin.data)); const firstClaim = await claimJob(settings.leaseMs); assert.ok(firstClaim);
      const firstData = await loadGeneration(firstClaim); const firstContext = { ...firstData, claim: firstClaim, payload: jobPayload.parse(firstData.job.payload), signal: new AbortController().signal, update: async () => {} }; assert.deepEqual(firstData.job.steps, ["assets"]);
      const activeAssets = firstData.project.steps.find(step => step.key === "assets")!; const beforeVoice = firstData.project.steps.find(step => step.key === "voz")!;
      const mockPlate = async (_bytes: Buffer, id: string) => draftArtifact(`${id}-plate.mp4`, Buffer.from(`fixture plate ${id}; not a rendered video`));
      await assert.rejects(makeMotionAssets(firstContext, { clip: async (...args) => { assert.ok(args[6]); const checkpoint = asJsonObject(asJsonObject((await findProject(studio, pid))!.config).preparacion_visual); assert.equal((checkpoint.escenas as unknown[]).length, 6, "all frames must be persisted before the first clip capability check"); return { reason: capabilities.reason, blocked: "capability" }; }, plate: mockPlate }), /primer fotograma/);
      const failed = (await findProject(studio, pid))!; const checkpoint = asJsonObject(asJsonObject(failed.config).preparacion_visual); assert.equal(checkpoint.estado, "clips_pendientes"); assert.equal((checkpoint.escenas as unknown[]).length, 6); assert.deepEqual(failed.steps.find(step => step.key === "assets"), activeAssets);
      const completedFrames = await d.jobOperation.count({ where: { job: { projectId: failed.id }, provider: "openrouter", key: { startsWith: "reference-frame:" }, state: "completed" } }); assert.ok(completedFrames >= 6);
      const blockedReport = await request(`${endpoint}/hibrido`); assert.equal(blockedReport.data.fotogramas.length, 6); assert.match(blockedReport.data.bloqueo, /primer fotograma/); assert.equal((await fetch(base + blockedReport.data.fotogramas[0].url, { headers: { Cookie: cookie } })).status, 200);
      await closeJob(firstClaim, new StageFailure("CLIP_CAPABILITY_BLOCKED", capabilities.reason));
      const retry = await request(`${endpoint}/generar`, "POST", { pasos: ["assets"], modo: "pendientes" }); assert.equal(retry.response.status, 202); const retryClaim = await claimJob(settings.leaseMs); assert.ok(retryClaim); const retryData = await loadGeneration(retryClaim); const retryContext = { ...retryData, claim: retryClaim, payload: jobPayload.parse(retryData.job.payload), signal: new AbortController().signal, update: async () => {} }; let clips = 0;
      const prepared = await makeMotionAssets(retryContext, { clip: async (_ctx, _dir, shot) => { clips++; return { file: await draftArtifact(`${shot.id}.mp4`, Buffer.from(`mock clip ${shot.id}; no provider or renderer`)), reason: "Clip simulado, no renderizado." }; }, plate: mockPlate });
      assert.equal(clips, 2); assert.equal(await d.jobOperation.count({ where: { job: { projectId: failed.id }, provider: "openrouter", key: { startsWith: "reference-frame:" }, state: "completed" } }), completedFrames, "resume must not create or charge the frames again");
      await publishStage(retryClaim, "assets", prepared, 10); const ready = (await findProject(studio, pid))!; assert.deepEqual(ready.steps.find(step => step.key === "voz"), beforeVoice);
      assert.equal((asJsonObject(ready.config).preparacion_visual as { estado: string }).estado, "listo");
      await request(`${endpoint}/historia`, "PUT", { clips: "graficos" }); const alternative = await request(`${endpoint}/generar`, "POST", { pasos: ["assets"], modo: "pendientes" }); assert.equal(alternative.response.status, 202); const alternativeClaim = await claimJob(settings.leaseMs); assert.ok(alternativeClaim); const altData = await loadGeneration(alternativeClaim); const altContext = { ...altData, claim: alternativeClaim, payload: jobPayload.parse(altData.job.payload), signal: new AbortController().signal, update: async () => {} };
      const graphics = await makeMotionAssets(altContext, { clip: async () => { throw new Error("explicit graphics must never call a video provider"); }, plate: mockPlate }); assert.ok((graphics.outputs.escenas as unknown as { tipo_visual: string }[]).every(scene => scene.tipo_visual === "fotograma_graficos")); await publishStage(alternativeClaim, "assets", graphics, 10);
      assert.equal(await d.export.count(), 0); assert.equal(await d.costEvent.count({ where: { simulated: false } }), 0);
      console.log("DYNAMIC_STORY_OK: old project classic, new project dynamic, style persists without voice/script mutation; six private frames before unsupported clip; phone/search/serial story fixture; retry reuses all frame operations; explicit graphics creates no clips; no renders or paid calls.");
    }
    if (process.env.STUDIO_CAST_QA === "1") {
      if (process.env.STUDIO_CAST_INDEPENDENT_TEST === "1") { const previewProject = (await findProject(studio, pid))!; await d.stepState.update({ where: { id: previewProject.steps.find(step => step.key === "guion")!.id }, data: { outputs: { short_plan: { invalido: true }, bloques: [] } } }); }
      // Optional bounded manual technical check in the integrated browser. No complete generation.
      worker = spawn(process.execPath, ["--import", "tsx", "src/server/worker/main.ts"], { env: { ...process.env }, windowsHide: true, stdio: "ignore" });
      await mkdir(".local", { recursive: true }); const stop = resolve(".local/cast-qa.stop"); await rm(stop, { force: true });
      console.log(`CAST_QA_READY ${base}/proyecto/${pid} usuario=cast-fixture password=cast-fixture-123 stop=${stop}`);
      await writeFile(join(logRoot, "cast-evidence.json"), JSON.stringify(evidence, null, 2));
      for (let i = 0; i < 1200 && !await stat(stop).then(() => true).catch(() => false); i++) await wait(500);
    }
    await writeFile(join(logRoot, "cast-server.log"), logs);
  } finally {
    for (const child of [worker, server]) if (child?.pid && child.exitCode === null) { if (process.platform === "win32") { try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); } catch {} } else child.kill("SIGTERM"); }
    await writeFile("tsconfig.json", typescriptBefore);
    mock.restoreAll(); await getPrisma().$disconnect(); await schema.end().catch(() => {});
    if (created) { assert.match(name, /^delta_cast_test_[a-f0-9]{16}$/); await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    await admin.end(); assert.ok(root.startsWith(join(tmpdir(), "delta-cast-test-"))); await rm(root, { recursive: true, force: true });
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]; Object.assign(process.env, previous);
  }
});
