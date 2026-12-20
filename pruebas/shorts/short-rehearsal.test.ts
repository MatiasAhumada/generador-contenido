import assert from "node:assert/strict";
import { test } from "node:test";
import { planRehearsal, rehearsalQuote, type RehearsalInput } from "../../src/lib/short-rehearsal";

function input(): RehearsalInput {
  return { duration: 30, marksOrigin: "provider", marks: Array.from({ length: 60 }, (_, i) => ({ w: `voz${i}`, s: i * .5, e: i * .5 + .4 })),
    assets: [{ id: "kiosco", checksum: "saved-background" }, { id: "cliente", checksum: "saved-character" }, { id: "telefono", checksum: "saved-phone" }],
    continuity: { character: "Cliente, pelo castaño corto", wardrobe: "Remera violeta", props: ["teléfono", "alfajor"] }, endingAction: "El kiosquero se queda mirando la papa que baila.",
    shots: Array.from({ length: 12 }, (_, i) => ({ id: `P${i + 1}`, word: i * 5, action: `Acción ${i}`, reaction: `Reacción ${i}`, layers: ["kiosco", "cliente", "telefono"], motion: "Mano levanta el teléfono; ojos siguen la pantalla", paidVideo: i === 0 })) };
}
test("30 segundos y doce acciones sobre audio continuo, cortes por marcas y capas compartidas", () => {
  const source = input(); const plan = planRehearsal(source);
  assert.equal(plan.shots[0].start, 0); assert.equal(plan.shots.at(-1)!.end, 30); assert.equal(plan.audioRate, 1);
  assert.deepEqual(plan.subtitles, source.marks);
  plan.shots.slice(1).forEach((shot, i) => { assert.equal(shot.start, source.marks[source.shots[i + 1].word].s); assert.equal(shot.start, plan.shots[i].end); });
  assert.equal(new Set(plan.shots.flatMap(shot => shot.assets.map(asset => asset.checksum))).size, 3);
});
test("rechaza duración corta, marcas estimadas, hueco final vacío y corte sin acción nueva", () => {
  assert.throws(() => planRehearsal({ ...input(), duration: 29.9 }));
  assert.throws(() => planRehearsal({ ...input(), marksOrigin: "estimated" }));
  const empty = input(); empty.marks.at(-1)!.e = 29.6; empty.endingAction = ""; assert.throws(() => planRehearsal(empty));
  const repeat = input(); repeat.shots[1].action = repeat.shots[0].action; repeat.shots[1].reaction = repeat.shots[0].reaction; assert.throws(() => planRehearsal(repeat));
});
test("continuidad verificable y máximo un clip; más planos no agregan llamadas", () => {
  const missing = input(); missing.shots[1].layers.push("otro-pelo"); assert.throws(() => planRehearsal(missing));
  const paid = input(); paid.shots[1].paidVideo = true; assert.throws(() => planRehearsal(paid));
  const quote = rehearsalQuote({ committed: 0, images: [.018, .018, .018], voice: .00724, clip: .16, paidClips: 1, limit: 1.5 });
  assert.ok(Math.abs(quote.pending - .22124) < .000001); assert.equal(quote.fits, true); assert.equal(quote.autoRetry, false);
  assert.equal(rehearsalQuote({ committed: 1.4, images: [], voice: 0, clip: .16, paidClips: 1, limit: 2 }).fits, false);
  assert.equal(rehearsalQuote({ committed: 0, images: [], voice: 0, clip: null, paidClips: 0, limit: 1.5 }).fits, true);
});
