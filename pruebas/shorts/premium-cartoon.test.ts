import { test } from "node:test";
import assert from "node:assert/strict";
import { animationStyles } from "@/constants/animation.constant";
import { assertPurchase } from "@/server/domain/production-spending";
import { productionTarget } from "@/server/domain/production-plan";
import { localAdapters } from "@/server/domain/local-animation";
import sharp from "sharp";
import { cartoonSvg } from "@/lib/cartoon-scene";
import { studioShortRequest } from "@/schemas/short.schema";
import { cartoonFixture } from "@/server/pipeline/automatic-short";
import { premiumCartoonShots } from "@/server/pipeline/motion-plan";
import { cartoonBases, cartoonCard } from "@/server/pipeline/story-style";
import { verifySceneMotion } from "@/server/pipeline/motion-render";
import { cartoonBackdropPrompt } from "@/server/services/editorial-scene-frames.service";

test("la caricatura premium requiere selección explícita y no admite estilos ajenos", () => {
  const request = { idea: "El misterio del taller", duracion: 45, estilo: "comic", flujo_idea_v2: true };
  assert.equal(studioShortRequest.parse(request).premium, undefined);
  assert.equal(studioShortRequest.parse({ ...request, premium: {} }).premium?.bases, 6);
  assert.equal(studioShortRequest.parse({ ...request, premium: { bases: 4 } }).premium?.bases, 4);
  assert.ok(!studioShortRequest.safeParse({ ...request, premium: { bases: 5 } }).success);
  assert.ok(!studioShortRequest.safeParse({ ...request, estilo: "3d", premium: {} }).success);
  assert.equal(cartoonBases({ modalidad: "local", caricatura_v1: 6 }), undefined);
  assert.equal(cartoonBases({ editorial_fotograma_v1: true }), undefined);
});

for (const style of animationStyles) {
  test(`El motor local ${style} nunca activa ilustraciones premium`, () => {
    const config = { shorts: { modalidad: "local", style, duration: 57 }, modalidad: "premium", caricatura_v1: 6 };
    assert.equal(productionTarget(config).estilo, style);
    assert.ok(localAdapters[style]);
    assert.equal(cartoonBases(config), undefined);
    assert.throws(() => assertPurchase({ config, steps: [] }, null, "assets"), { code: "LOCAL_VISUAL_DISABLED" });
  });
}

const stories = [
  ["Relato", "La clienta descubre su turno duplicado", "agenda"],
  ["Concepto abstracto", "La incertidumbre se representa con una caja cerrada", "caja"],
  ["Explicación", "Cómo comparar un teléfono con la ficha del taller", "telefono"],
] as const;

for (const [kind, idea, prop] of stories) {
  test(`${kind} con cuatro y seis bases verticales`, async () => {
    for (const count of [4, 6] as const) {
      const story = cartoonFixture(idea, count);
      const bases = story.direccion.escenas.map((planned, index) => {
        planned.direccion.utileria = prop;
        planned.accion = `${idea}. ${planned.accion}`;
        assert.match(cartoonBackdropPrompt(planned), /9:16/);
        return {
          planned, characters: story.direccion.personajes, bloque: story.guion.bloques[index].id,
          texto: story.guion.bloques[index].texto, t_in: index * 6, t_out: (index + 1) * 6,
          frame: { path: `${planned.id}.webp`, checksum: String(index).repeat(64) },
        };
      });
      const shots = premiumCartoonShots(bases);
      assert.equal(shots.length, { 4: 10, 6: 11 }[count]);
      assert.equal(shots.at(-1)?.t_out, bases.at(-1)?.t_out);
      for (const [index, shot] of shots.entries()) {
        assert.equal(shot.t_in, shots[index - 1]?.t_out ?? 0);
        assert.deepEqual(shot.animacion.personajes[0], cartoonCard.protagonista);
        const svg = cartoonSvg(shot.animacion, 2, 360, 640);
        assert.doesNotMatch(svg, /<text/);
        const { info, data: pixels } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        assert.equal(info.width * 16, info.height * 9);
        assert.ok(!pixels.subarray(info.width * 4 * 512).some((channel, offset) => offset % 4 === 3 && channel > 0));
        await verifySceneMotion(shot.animacion, "local");
      }
    }
  });
}
