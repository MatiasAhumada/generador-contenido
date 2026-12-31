import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { test } from "node:test";
import puppeteer from "puppeteer-core";
import { graphicPlan } from "@/server/domain/graphic-plan";
import { graphicSample, verifyGraphicRuntime } from "@/server/pipeline/graphic-sample";
import { mediaEnvironment } from "@/server/pipeline/media-process";

const variants = [
  { style: "vectorial", scale: 1.5 },
  { style: "tecnico", series: "dobles" },
  { style: "minimal", variant: "arbol" },
  { style: "minimal", variant: "escalones" },
] as const;

const marks = [0, 9, 18, 28, 38, 48].map((second, i) => ({ second, label: "Etapa " + (i + 1) }));
const base = { duration: 57, marks };

test("solo parámetros cerrados y recursos verificados", () => {
  for (const change of [{ html: "<script>" }, { duration: 54 }, { duration: 60 }, { scale: 2 },
    { marks: marks.slice(1) }, { marks: [...marks.slice(0, 2), marks[1]] },
    { marks: [{ second: 0, label: "</script>" }, ...marks.slice(1)] }]) {
    assert.throws(() => graphicPlan.parse({ ...base, ...variants[0], ...change }));
  }
  assert.throws(() => graphicPlan.parse({ ...base, ...variants[1], values: [999] }));
  assert.throws(() => verifyGraphicRuntime("minimal", ""), /minimal/);
});

for (const variant of variants) {
  const name = variant.style === "minimal" ? "minimal-" + variant.variant : variant.style;
  test(name + " · 57 s sin red", async () => {
    const plan = { ...base, ...variant };
    const html = await graphicSample(plan);
    assert.equal(await graphicSample(plan), html);
    const executablePath = process.env.STUDIO_CHROMIUM_BINARY || undefined;
    const browser = await puppeteer.launch({ executablePath, channel: executablePath ? undefined : "chrome",
      pipe: true, env: mediaEnvironment(), defaultViewport: { width: 540, height: 960 },
      args: ["--disable-background-networking", "--disable-sync", "--no-first-run"] });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", e => errors.push(String(e)));
      page.on("request", r => { if (!r.url().startsWith("data:")) errors.push(r.url()); });
      await page.setOfflineMode(true);
      await page.setContent(html);
      for (const [i, mark] of marks.entries()) {
        for (const time of [mark.second, mark.second + 2, (marks[i + 1]?.second ?? 57) - .01]) {
          const frame = await page.evaluate(t => {
            (window as Window & { seek?: (time: number) => void }).seek?.(t);
            const footer = document.querySelector("footer")!;
            const range = document.createRange();
            range.selectNodeContents(footer);
            const box = range.getBoundingClientRect();
            const shot = [...document.querySelectorAll<SVGGElement>(".shot")].find(s => s.style.display !== "none");
            const canvas = document.querySelector("canvas");
            return {
              label: footer.textContent, readable: box.left >= 24 && box.right <= 516 && box.height >= 30 && box.bottom < 900,
              width: shot?.querySelector("circle")?.getBoundingClientRect().width,
              bars: Array.from(shot?.querySelectorAll("rect") ?? [], r => r.height.baseVal.value),
              labels: Array.from(shot?.querySelectorAll("text") ?? [], r => r.textContent),
              ink: canvas?.getContext("2d")?.getImageData(0,0,540,960).data.filter((v,k) => k%4===3 && v>0).length,
            };
          }, time);
          assert.equal(frame.label, mark.label);
          assert.ok(frame.readable);
          if (variant.style === "vectorial") assert.ok(Math.abs((frame.width ?? 0) - 280 * 1.5 ** (i/5)) < .01);
          if (variant.style === "tecnico") {
            assert.deepEqual(frame.bars, [12,24,48,96,192,384].slice(0,i+1));
            assert.deepEqual(frame.labels.slice(0,3), ["0","16","32"]);
            assert.equal(frame.labels.at(-3), String(2 ** i));
          }
          if (variant.style === "minimal" && time > mark.second) assert.ok((frame.ink ?? 0) > 500);
        }
      }
      assert.deepEqual(errors, []);
      await mkdir(".local/graphics", { recursive: true });
      await writeFile(".local/graphics/" + name + ".html", html);
      await writeFile(".local/graphics/" + name + ".json", JSON.stringify(plan, null, 2));
    } finally { await browser.close(); }
  });
}
