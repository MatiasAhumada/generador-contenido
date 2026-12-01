import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import puppeteer, { type Page } from "puppeteer-core";

const origin = process.env.STUDIO_BROWSER_TEST_ORIGIN;

function button(page: Page, label: string, role = "button") {
  return page.locator(`::-p-aria([name=${JSON.stringify(label)}][role=${JSON.stringify(role)}])`);
}

async function textVisible(page: Page, text: string) {
  await page.waitForFunction((value) => document.body.innerText.includes(value), { timeout: 90_000 }, text);
}

async function fit(page: Page, width: number, height: number) {
  await page.setViewport({ width, height });
  const layout = await page.evaluate(() => new Promise<{ content: number; viewport: number }>((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done({ content: document.documentElement.scrollWidth, viewport: window.innerWidth })));
  }));
  assert.ok(layout.content <= layout.viewport, `Contenido de ${layout.content}px en una pantalla de ${layout.viewport}px (${page.url()}).`);
}

test("portal, edición, carga, cancelación y exportación desde el navegador", { skip: !origin, timeout: 240_000 }, async () => {
  const base = new URL(origin!);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname), "Usá un estudio de prueba local.");
  const browser = await puppeteer.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    const browserErrors: string[] = [];
    page.on("pageerror", (error) => browserErrors.push(String(error)));
    const address = (path: string) => new URL(path, base).href;
    const waitForPath = (path: string) => page.waitForFunction((value) => location.pathname === value, {}, path);
    const title = `Recorrido de estudio ${Date.now()}`;
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(address("/studio"), { waitUntil: "domcontentloaded" });
    await waitForPath("/login");
    await fit(page, 375, 812);
    await page.locator("#studio-username").fill("Alice");
    await page.locator("#studio-password").fill("clave sintética Nº1!");
    await Promise.all([waitForPath("/studio"), button(page, "Entrar al estudio").click()]);
    await textVisible(page, "Estudio de video");
    const diagnostic = await page.evaluate(() => fetch("/api/salud").then((response) => response.json()));
    assert.equal(diagnostic.simulado, true, "Se requiere un estudio configurado con proveedores simulados.");
    assert.equal(diagnostic.ok, true, "Se requiere un worker activo con acceso a medios.");
    await button(page, "Cambiar tema").click();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("light")), true);
    await button(page, "Cambiar tema").click();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), true);
    await button(page, "Nuevo proyecto").click();
    await page.locator("#project-name").fill(title);
    await page.locator("#project-source").fill("En el taller del barrio se arreglan bicicletas. Las vecinas aprenden a calibrar los frenos y compartir herramientas.");
    await page.locator("#project-duration").fill("10");
    await button(page, "Crear proyecto").click();
    await page.waitForFunction(() => location.pathname.startsWith("/proyecto/"));
    const projectPath = new URL(page.url()).pathname;
    await fit(page, 375, 812);
    await page.locator("#source-title").fill("Un taller de bicicletas");
    await button(page, "Guardar material").click();
    await textVisible(page, "Material guardado.");
    await button(page, "Imágenes", "tab").click();
    await textVisible(page, "Moodboard compartido");
    await textVisible(page, "Elegí al menos tres referencias reales para crear el moodboard.");
    await fit(page, 375, 812);
    await button(page, "Cambiar tema").click();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("light")), true);
    await button(page, "Cambiar tema").click();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), true);
    const file = await page.waitForSelector("input#visual-files:not(:disabled)");
    assert.ok(file);
    await file.uploadFile(resolve("public/studio-media/delta.png"));
    await textVisible(page, "Referencia cargada.");
    await page.locator("fieldset input[type=checkbox]").click();
    await page.locator("#visual-guide").fill("Documental de barrio con luz suave.");
    await button(page, "Guardar estilo").click();
    await textVisible(page, "Estilo visual guardado.");

    await fit(page, 768, 1024);
    await button(page, "Generar video").click();
    await button(page, "Iniciar generación").click();
    await button(page, "Cancelar trabajo").click();
    await textVisible(page, "Trabajo cancelado");

    await fit(page, 1440, 900);
    const stream = page.waitForResponse((response) => response.url().endsWith("/eventos") &&
      response.headers()["content-type"]?.includes("text/event-stream") === true);
    await button(page, "Generar video").click();
    await button(page, "Iniciar generación").click();
    await stream;
    await textVisible(page, "Trabajo listo");
    await button(page, "Montaje", "tab").click();
    const download = await page.waitForSelector("a[download]");
    assert.ok(download);
    const delivery = await download.evaluate(async (link) => {
      const response = await fetch(link.href, { headers: { Range: "bytes=0-31" } });
      const prefix = await response.arrayBuffer();
      return { status: response.status, type: response.headers.get("content-type"), disposition: response.headers.get("content-disposition"),
        bytes: prefix.byteLength, box: new TextDecoder().decode(prefix.slice(4, 8)) };
    });
    assert.equal(delivery.status, 206);
    assert.equal(delivery.type, "video/mp4");
    assert.match(delivery.disposition ?? "", /^attachment/i);
    assert.equal(delivery.bytes, 32);
    assert.equal(delivery.box, "ftyp");

    await page.goto(address(`${projectPath}/paso/voz`), { waitUntil: "domcontentloaded" });
    assert.equal(new URL(page.url()).searchParams.get("tab"), "voz");
    await page.goto(address(`/asistente?proyecto=${projectPath.split("/").at(-1)}`), { waitUntil: "domcontentloaded" });
    await page.locator("#assistant-question").fill("¿Qué pasos están listos?");
    await button(page, "Enviar consulta").click();
    await textVisible(page, "La charla está en modo simulado.");

    await page.goto(address("/trabajos"), { waitUntil: "domcontentloaded" });
    await textVisible(page, title);
    await textVisible(page, "Cancelado");
    await page.goto(address(projectPath), { waitUntil: "domcontentloaded" });
    await button(page, "Opciones del proyecto").click();
    await button(page, "Mover a la papelera").click();
    await button(page, "Confirmar traslado").click();
    await waitForPath("/papelera");
    await textVisible(page, title);
    await button(page, `Restaurar ${title}`).click();
    await textVisible(page, "Proyecto restaurado.");
    await button(page, "Cerrar sesión").click();
    await waitForPath("/login");
    await page.goto(address(projectPath), { waitUntil: "domcontentloaded" });
    await waitForPath("/login");
    assert.equal(new URL(page.url()).searchParams.get("next"), projectPath);
    assert.deepEqual(browserErrors, []);
  } finally {
    await browser.close();
  }
});
