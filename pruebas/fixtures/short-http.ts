import assert from "node:assert/strict";
import axios from "axios";
import { z } from "zod";

const origin = z.url().parse(process.env.STUDIO_BROWSER_TEST_ORIGIN);
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname));
export const shortHttp = axios.create({ baseURL: origin, validateStatus: () => true, maxRedirects: 0, proxy: false });
const csrfSchema = z.object({ csrfToken: z.string() });

export async function shortLogin(username: string, password: string) {
  const anonymous = await shortHttp.get("/api/csrf");
  const initialCookie = anonymous.headers["set-cookie"]?.[0].split(";")[0];
  assert.ok(initialCookie);
  const session = await shortHttp.post("/api/login", { username, password }, { headers: {
    Cookie: initialCookie, "X-CSRF-Token": csrfSchema.parse(anonymous.data).csrfToken,
  } });
  assert.equal(session.status, 200);
  const cookie = session.headers["set-cookie"]?.[0].split(";")[0];
  assert.ok(cookie);
  const csrf = await shortHttp.get("/api/csrf", { headers: { Cookie: cookie } });
  return { Cookie: cookie, "X-CSRF-Token": csrfSchema.parse(csrf.data).csrfToken };
}

export async function prepareSyntheticConnections(headers: Record<string, string>) {
  const setup = await shortHttp.get("/api/shorts/setup", { headers });
  assert.ok(z.object({ simulado: z.literal(true) }).safeParse(setup.data).success, "Este helper solo opera en modo fixture.");
  for (const provider of ["cartesia", "openrouter"]) {
    const saved = await shortHttp.post("/api/shorts/setup", { accion: "clave", proveedor: provider, clave: `fixture-${provider}-only` }, { headers });
    assert.equal(saved.status, 200);
  }
  assert.equal((await shortHttp.post("/api/shorts/setup", { accion: "conectar" }, { headers })).status, 200);
  assert.equal((await shortHttp.post("/api/shorts/setup", { accion: "completar_simulacion" }, { headers })).status, 200);
}
