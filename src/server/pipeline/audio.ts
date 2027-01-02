import { createHash } from "node:crypto";
import { z } from "zod";
import { requirePrice } from "@/server/domain/spending";
import { CARTESIA_REFERENCE_USD_PER_CHARACTER } from "@/constants/production-cost.constant";
import type { ArtifactDraft, JobClaim, StageResult } from "@/server/domain/job";
import { asJsonObject } from "@/server/domain/json";
import { draftArtifact, jsonDraft } from "./artifacts";
import { words, type ScriptBlock, type VoiceOptions } from "./text";
import { effectiveVoiceId } from "@/server/providers/cartesia";
import { durationFor, fixtureVoice, SAMPLE_RATE, wordMark, type WordMark } from "@/server/domain/pcm";
import { speechModel, speech } from "@/server/providers/openrouter-speech";
import { completedReceipt, finishOperation, jobReceipt, recordOperationReceipt, rejectOperation, reserveOperation } from "@/server/repository/accounting.repository";
import { ProviderRejected, StageFailure } from "@/server/errors/job-errors";
import { readBlob } from "@/server/storage/media";
import { directShortAudio, allocateShortSeconds } from "./short-audio";
import type { VoiceBeat } from "@/schemas/voice-direction.schema";
import { alignWords } from "@/server/domain/narration";
import { LOCAL_RELEASE_SECONDS } from "@/constants/story.constant";

const WAV_HEADER = 44;
const MAX_SECTION_CHARS = 4500;
const MAX_AUDIO_TOTAL = SAMPLE_RATE * 2 * 7200;
const checksum = z.string().regex(/^[0-9a-f]{64}$/);
export const sectionSchema = z.object({
  id: z.string(), bloques: z.array(z.string()).min(1), archivo: z.string().optional(),
  t_in: z.number().nonnegative(), t_out: z.number().nonnegative(),
  marcas: z.array(wordMark).optional(), estimadas: z.boolean().optional(), dirigida: z.boolean().optional(),
  ritmo_aplicado: z.number().positive().optional(), duracion_original: z.number().positive().optional(),
});
const receiptSchema = z.object({ checksum, bytes: z.string().regex(/^\d+$/), marks: z.array(wordMark), estimated: z.boolean() });

export interface AudioPart { id: string; blocks: string[]; pcm: Buffer; marks: WordMark[]; estimated: boolean; directed?: boolean; playbackRate?: number; originalSeconds?: number; }
export interface SpeechContext {
  claim: JobClaim; projectId: string; signal: AbortSignal; voice: VoiceOptions; rate: string | null; fixture: boolean;
  update: (fraction: number, message: string) => Promise<void>;
  slotSeconds?: number;
  flexibleDuration?: boolean;
  local?: boolean;
  minimumSeconds?: number;
  directions?: Record<string, VoiceBeat>;
}
function selectedVoice(context: SpeechContext) {
  if (context.voice.proveedor === "openrouter") {
    if (!context.voice.modelo_openrouter || !context.voice.voz_openrouter) throw new StageFailure("OPENROUTER_VOICE_REQUIRED", "Elegí un modelo y una voz de OpenRouter para esta tarjeta.");
    return { model: context.voice.modelo_openrouter, id: context.voice.voz_openrouter };
  }
  return { model: context.voice.modelo, id: effectiveVoiceId(context.voice) };
}

export function encodeWav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(WAV_HEADER);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function wavPcm(wav: Buffer): Buffer {
  if (wav.length < WAV_HEADER || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw new StageFailure("INVALID_WAV", "La pista guardada no es un WAV válido.");
  }
  let compatible = false;
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const name = wav.toString("ascii", offset, offset + 4);
    const length = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + length > wav.length) break;
    if (name === "fmt " && length >= 16) {
      compatible = wav.readUInt16LE(start) === 1 && wav.readUInt16LE(start + 2) === 1 &&
        wav.readUInt32LE(start + 4) === SAMPLE_RATE && wav.readUInt16LE(start + 14) === 16;
    }
    if (name === "data" && compatible && length % 2 === 0) return wav.subarray(start, start + length);
    offset = start + length + length % 2;
  }
  throw new StageFailure("INVALID_WAV", "La pista guardada no usa PCM mono compatible.");
}

function spokenText(raw: string): string {
  return raw.replace(/<[^<>]*>/g, (mark) => {
    if (/^<break\s+time="\d{1,4}ms"\s*\/>$/i.test(mark)) return mark;
    return "";
  }).trim();
}

export function groupsFor(blocks: ScriptBlock[]) {
  const count = Math.min(6, Math.max(1, Math.ceil(blocks.length / 10)));
  const groups: { id: string; blocks: ScriptBlock[]; length: number }[] = [];
  for (const block of blocks) {
    const length = Array.from(spokenText(block.texto)).length;
    if (length > MAX_SECTION_CHARS) throw new StageFailure("SECTION_TOO_LONG", "Dividí el bloque largo antes de sintetizarlo.");
    let current = groups.at(-1);
    if (!current || current.blocks.length >= count || current.length + length + 1 > MAX_SECTION_CHARS) {
      current = { id: `SB${String(groups.length + 1).padStart(3, "0")}`, blocks: [], length: 0 };
      groups.push(current);
    }
    current.blocks.push(block);
    current.length += length + 1;
  }
  return groups;
}

export async function renderSection(id: string, blocks: ScriptBlock[], context: SpeechContext): Promise<AudioPart> {
  const text = blocks.map((block) => spokenText(block.texto)).join(" ").trim();
  if (!words(text).length || Array.from(text).length > MAX_SECTION_CHARS) {
    throw new StageFailure("INVALID_VOICE_TEXT", "La sección de voz está vacía o excede el tamaño permitido.");
  }
  const characters = Array.from(text).length;
  const ids = blocks.map((block) => block.id);
  const selection = selectedVoice(context);
  const operation = `voice:${id}:${createHash("sha256").update(JSON.stringify({ text, proveedor: context.voice.proveedor, modelo: selection.model, voz: selection.id, velocidad: context.slotSeconds ? "normal" : context.voice.velocidad, idioma: context.voice.idioma })).digest("hex")}`;
  const previousJobReceipt = await jobReceipt(context.claim.id, id);
  if (previousJobReceipt) return restoreSection(id, ids, previousJobReceipt);
  const previousReceipt = await completedReceipt(context.claim.studioId, context.projectId, operation, context.fixture);
  if (previousReceipt) return restoreSection(id, ids, previousReceipt);
  if (!context.fixture && context.voice.proveedor !== "openrouter") throw new ProviderRejected("OPENROUTER_VOICE_REQUIRED", "Elegí una voz de OpenRouter antes de regenerar el audio histórico.");
  const reservation = await reserveOperation(context.claim, operation, context.voice.proveedor === "openrouter" ? requirePrice(context.rate) : CARTESIA_REFERENCE_USD_PER_CHARACTER, characters, context.fixture, selection.model, context.voice.proveedor);
  if (reservation.receipt) {
    return restoreSection(id, ids, reservation.receipt);
  }

  try {
    context.signal.throwIfAborted();
    let reply;
    if (context.fixture) reply = await fixtureVoice(text, context.slotSeconds ? { ...context.voice, velocidad: "normal" } : context.voice, context.signal);
    else reply = await speech.synthesize(context.claim.studioId, { text, model: speechModel.parse(selection.model), voice: selection.id }, context.signal);
    const chunk = await draftArtifact(`${id}.pcm`, reply.pcm);
    const receipt = asJsonObject({ checksum: chunk.checksum, bytes: chunk.bytes.toString(), marks: reply.marks, estimated: reply.estimated });
    await recordOperationReceipt(context.claim, operation, receipt);
    await finishOperation(context.claim, operation, selection.model, characters, context.fixture, receipt, context.voice.proveedor, reply.cost);
    return { id, blocks: ids, pcm: reply.pcm, marks: reply.marks, estimated: reply.estimated };
  } catch (error) {
    if (error instanceof ProviderRejected || (context.fixture && context.signal.aborted)) {
      await rejectOperation(context.claim, operation);
    }
    throw error;
  }
}

async function restoreSection(id: string, blocks: string[], rawReceipt: unknown): Promise<AudioPart> {
  const saved = receiptSchema.parse(rawReceipt);
  const pcm = await readBlob(saved.checksum).catch(() => null);
  if (!pcm || BigInt(pcm.length) !== BigInt(saved.bytes) || createHash("sha256").update(pcm).digest("hex") !== saved.checksum) {
    throw new StageFailure("PROVIDER_RESULT_UNAVAILABLE", "El proveedor cobró una sección cuyo audio guardado ya no está disponible.");
  }
  return { id, blocks, pcm, marks: saved.marks, estimated: saved.estimated };
}

function rounded(time: number): number {
  return Number(time.toFixed(3));
}

export function pcmMetrics(pcm: Buffer) {
  let sum = 0; let peak = 0; let clipped = 0;
  for (let offset = 0; offset + 1 < pcm.length; offset += 2) {
    const sample = Math.abs(pcm.readInt16LE(offset)); sum += (sample / 32768) ** 2; peak = Math.max(peak, sample / 32768);
    if (sample >= 32767) clipped++;
  }
  return { rms: Math.sqrt(sum / Math.max(1, pcm.length / 2)), peak, clippedSamples: clipped };
}

export function localPart(id: string, blocks: string[], wav: Buffer, input: { start: number; end: number }, marks: WordMark[], estimated: boolean): AudioPart {
  const pcm = wavPcm(wav);
  const start = Math.min(pcm.length, Math.max(0, Math.floor(input.start * SAMPLE_RATE) * 2));
  const finish = Math.min(pcm.length, Math.max(start, Math.ceil(input.end * SAMPLE_RATE) * 2));
  const local = marks.filter((mark) => mark.s >= input.start && mark.s < input.end).map((mark) => ({
    w: mark.w, s: rounded(mark.s - input.start), e: rounded(Math.min(input.end, mark.e) - input.start),
  }));
  if (finish <= start) throw new StageFailure("INVALID_SECTION", "No se encontró audio para la sección guardada.");
  return { id, blocks, pcm: pcm.subarray(start, finish), marks: local, estimated };
}

function blockRanges(blocks: ScriptBlock[], marks: WordMark[]) {
  let first = 0;
  return blocks.map((block, index) => {
    let next = first + words(block.texto).length;
    if (index === blocks.length - 1) next = marks.length;
    const span = marks.slice(first, next);
    first = next;
    return {
      id: block.id, texto: block.texto, narracion: block.texto.replace(/<[^<>]*>/g, ""),
      t_in: span[0]?.s ?? null, t_out: span.at(-1)?.e ?? null, palabras: span.length,
    };
  });
}

export async function assembleVoice(blocks: ScriptBlock[], sections: AudioPart[], context: SpeechContext, preview = false): Promise<StageResult> {
  const chunks: Buffer[] = [];
  const files: ArtifactDraft[] = [];
  const marks: WordMark[] = [];
  const sectionMeta = [];
  const allBlocks = [];
  let byteCount = 0;
  const byId = new Map(blocks.map((block) => [block.id, block]));
  let added = 0;
  const target = (context.slotSeconds ?? 0) * sections.length;
  const slots = target && !context.flexibleDuration ? allocateShortSeconds(sections, target, context.directions) : [];
  const speed = ["fast", "fastest"].includes(context.voice.velocidad) ? 1.5 : 1.25;
  const prepared: AudioPart[] = [];
  for (const [index, saved] of sections.entries()) {
    const direction = context.directions?.[saved.blocks[0]];
    prepared.push(context.slotSeconds ? await directShortAudio(saved, slots[index] ?? 0,
      direction ?? { intencion: "natural", pausa_antes: 0, pausa_despues: 0, ritmo: 1, frases: [] },
      context.signal, speed) : saved);
  }
  // Spread any minimum running time over scene breaks, leaving the hook untouched.
  let remaining = Math.max(0, Math.round((context.minimumSeconds ?? 0) * SAMPLE_RATE)
    - prepared.reduce((samples, part) => samples + part.pcm.length / 2, 0));
  for (const [index, source] of prepared.entries()) {
    const part = { ...source };
    const direction = context.directions?.[part.blocks[0]];
    if (index > 0 && remaining) {
      const extra = Math.ceil(remaining / (prepared.length - index));
      part.pcm = Buffer.concat([part.pcm, Buffer.alloc(extra * 2)]);
      remaining -= extra;
      added += extra / SAMPLE_RATE;
    }
    context.signal.throwIfAborted();
    if (!context.slotSeconds && index && context.voice.hueco_minimo > 0) {
      const pause = Buffer.alloc(Math.round(context.voice.hueco_minimo * SAMPLE_RATE) * 2);
      chunks.push(pause);
      byteCount += pause.length;
      added += durationFor(pause);
    }
    const start = byteCount / (SAMPLE_RATE * 2);
    chunks.push(part.pcm);
    byteCount += part.pcm.length;
    if (byteCount > MAX_AUDIO_TOTAL) throw new StageFailure("WAV_LIMIT", "La pista excede la duración permitida.");
    const end = byteCount / (SAMPLE_RATE * 2);
    const local = part.marks.filter((mark) => mark.s <= end - start).map((mark) => ({
      w: mark.w, s: rounded(mark.s + start), e: rounded(Math.min(end, mark.e + start)),
    }));
    const members = part.blocks.flatMap((id) => {
      const block = byId.get(id);
      if (!block) return [];
      return [block];
    });
    const aligned = alignWords(members.flatMap(block => words(block.texto)), local, marks.length);
    let timed = local;
    if (aligned.length) timed = aligned;
    else if (context.local) part.estimated = true;
    marks.push(...timed);
    const ranges = blockRanges(members, timed);
    if (context.slotSeconds && ranges.length === 1) { ranges[0].t_in = rounded(start); ranges[0].t_out = rounded(end); }
    allBlocks.push(...ranges);
    const filename = `${part.id}.wav`;
    if (!preview) files.push(await draftArtifact(filename, encodeWav(part.pcm)));
    sectionMeta.push({ id: part.id, bloques: part.blocks, archivo: filename, t_in: rounded(start), t_out: rounded(end),
      marcas: part.marks, estimadas: part.estimated, dirigida: Boolean(part.directed), ritmo_aplicado: part.playbackRate ?? 1, duracion_original: part.originalSeconds ?? durationFor(part.pcm), metricas: pcmMetrics(part.pcm), ...(direction && { direccion: direction }) });
  }
  if (context.local && !preview && marks.length) {
    const release = Math.round((marks[marks.length - 1].e + LOCAL_RELEASE_SECONDS) * SAMPLE_RATE) * 2;
    if (release > byteCount) {
      chunks.push(Buffer.alloc(release - byteCount));
      byteCount = release;
    }
  }
  if (!preview) files.push(await jsonDraft("palabras.json", marks.map((mark, indice) => ({
    indice, visible: mark.w, hablado: mark.w, inicio: mark.s, fin: mark.e, ...mark,
  }))));
  let audio = "narracion.wav";
  if (preview) audio = "preview.wav";
  files.push(await draftArtifact(audio, encodeWav(Buffer.concat(chunks, byteCount))));
  const duration = rounded(byteCount / (SAMPLE_RATE * 2));
  const output = asJsonObject({ pista: audio, archivo: audio, audio, meta: "audio_meta.json", duracion: duration,
    palabras: marks, bloques: allBlocks, secciones: sectionMeta, controles: { ...context.voice, ...(context.voice.proveedor === "cartesia" && { voz_id: effectiveVoiceId(context.voice) }) },
    simulado: context.fixture, estimadas: sectionMeta.some(section => section.estimadas), silencio_anadido: rounded(added),
    marcas_tts: {}, avisos_marcas: sectionMeta.some(section => section.estimadas) ? ["Los tiempos de palabras son estimados."] : [],
    avisos_audio: target && duration > target + .01 ? [`El montaje se amplió a ${duration.toFixed(1)} s para conservar la narración completa.`] : [],
    resumen: `${marks.length} palabras de audio` });
  files.push(await jsonDraft("audio_meta.json", output));
  return { outputs: output, files, size: marks.length };
}

export async function synthesizeBlocks(blocks: ScriptBlock[], context: SpeechContext): Promise<StageResult> {
  let groups = groupsFor(blocks);
  if (context.slotSeconds) groups = blocks.map((block, index) => ({ id: `SB${String(index + 1).padStart(3, "0")}`, blocks: [block], length: block.texto.length }));
  const sections: AudioPart[] = [];
  for (const [index, group] of groups.entries()) {
    await context.update((index + 0.15) / groups.length, `Sintetizando sección ${index + 1} de ${groups.length}`);
    sections.push(await renderDirectedSection(group.id, group.blocks, context));
  }
  await context.update(0.93, "Armando la pista y sus marcas");
  return assembleVoice(blocks, sections, context);
}

export async function renderDirectedSection(id: string, blocks: ScriptBlock[], context: SpeechContext): Promise<AudioPart> {
  if (blocks.length === 1 && spokenText(blocks[0].texto).length > MAX_SECTION_CHARS) {
    const sentences: string[] = []; let chunk = "";
    for (const word of spokenText(blocks[0].texto).split(/\s+/)) { if (chunk.length + word.length + 1 > 4000 && chunk) { sentences.push(chunk); chunk = ""; } chunk += (chunk ? " " : "") + word; } if (chunk) sentences.push(chunk);
    const parts = []; let seconds = 0; const marks: WordMark[] = []; let estimated = false;
    for (const [index, text] of sentences.entries()) { const part = await renderSection(`${id}-C${index + 1}`, [{ ...blocks[0], texto: text }], context); parts.push(part.pcm); marks.push(...part.marks.map(mark => ({ ...mark, s: mark.s + seconds, e: mark.e + seconds }))); seconds += durationFor(part.pcm); estimated ||= part.estimated; }
    return { id, blocks: [blocks[0].id], pcm: Buffer.concat(parts), marks, estimated };
  }
  const direction = context.directions?.[blocks[0]?.id];
  if (blocks.length !== 1 || !direction?.frases.length || direction.frases.map((phrase) => phrase.texto).join(" ").replace(/\s+/g, " ").trim() !== blocks[0].texto.replace(/\s+/g, " ").trim()) return renderSection(id, blocks, context);
  const chunks = []; const marks = []; let offset = 0; let estimated = false;
  for (const [index, phrase] of direction.frases.entries()) {
    const part = await renderSection(`${id}-F${index + 1}`, [{ ...blocks[0], texto: phrase.texto }], context);
    let gain = 1;
    if (phrase.intencion === "mas_bajo") gain = 0.84;
    if (phrase.intencion === "alivio") gain = 0.95;
    const pcm = Buffer.from(part.pcm);
    for (let offset = 0; offset + 1 < pcm.length; offset += 2) pcm.writeInt16LE(Math.round(pcm.readInt16LE(offset) * gain), offset);
    chunks.push(pcm); marks.push(...part.marks.map((mark) => ({ w: mark.w, s: mark.s + offset, e: mark.e + offset })));
    offset += durationFor(part.pcm); estimated ||= part.estimated;
    const pause = Buffer.alloc(Math.round(phrase.pausa_despues * SAMPLE_RATE) * 2); chunks.push(pause); offset += durationFor(pause);
  }
  return { id, blocks: [blocks[0].id], pcm: Buffer.concat(chunks), marks, estimated };
}
