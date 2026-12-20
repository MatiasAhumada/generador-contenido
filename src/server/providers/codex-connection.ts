import { STUDIO_NAME } from "@/constants/brand.constant";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { z } from "zod";
import type { CodexModel, CodexState } from "@/interfaces/connection.interface";
import { codexModelSchema } from "@/schemas/connection.schema";
import { studioCodexHome } from "@/server/config/codex";
import { ApiError } from "@/server/errors/api-error";
import { codexCommand, codexEnvironment, privateCodexHome, stopCodexProcess } from "./codex";

const failure = () => new ApiError(503, "CODEX_CONNECTION_UNAVAILABLE", "No se pudo conectar con Codex. Verificá que esté instalado en el equipo del servidor y reintentá.");
const rpcMessage = z.object({ id: z.number().optional(), result: z.unknown().optional(), error: z.unknown().optional(), method: z.string().optional(), params: z.unknown().optional() });
const accountResponse = z.object({ account: z.object({ type: z.string(), planType: z.string().optional() }).nullable() });
const modelPage = z.object({ data: z.array(z.unknown()), nextCursor: z.string().nullish() });
const completed = z.object({ loginId: z.string(), success: z.boolean() });
const deviceLogin = z.object({ type: z.literal("chatgptDeviceCode"), loginId: z.string(), verificationUrl: z.url(), userCode: z.string().min(1).max(80) });
const browserLogin = z.object({ type: z.literal("chatgpt"), loginId: z.string(), authUrl: z.url() });
const sessions = new Map<string, Promise<CodexConnection>>();
const REQUEST_MS = 20_000;
const LOGIN_MS = 15 * 60_000;

export class CodexConnection {
  private readonly child;
  private sequence = 0;
  private buffer = "";
  private closed = false;
  private loginId = "";
  private login: CodexState["login"] = null;
  private error: string | null = null;
  private timer: NodeJS.Timeout;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();

  constructor(home: string, private readonly onClose: () => void) {
    const binary = codexCommand();
    this.child = spawn(binary.command, [...binary.args, "app-server", "--listen", "stdio://", "-c", 'cli_auth_credentials_store="file"',
      "-c", "mcp_servers={}", "--disable", "hooks", "--disable", "shell_tool"], {
      cwd: home, env: codexEnvironment(home), stdio: "pipe", windowsHide: true, detached: process.platform !== "win32",
    });
    this.timer = setTimeout(() => this.close(), 60_000);
    this.timer.unref();
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (data: string) => this.consume(data));
    this.child.stderr.resume();
    this.child.stdin.on("error", () => this.close());
    this.child.on("error", () => this.close());
    this.child.on("close", () => this.close());
  }

  private consume(data: string) {
    this.buffer += data;
    if (this.buffer.length > 2_000_000) { this.close(); return; }
    let newline = this.buffer.indexOf("\n");
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      try {
        const message = rpcMessage.parse(JSON.parse(line));
        if (message.id != null) {
          const task = this.pending.get(message.id);
          if (task) {
            clearTimeout(task.timer); this.pending.delete(message.id);
            if (message.error) task.reject(failure());
            else task.resolve(message.result);
          }
        }
        if (message.method === "account/login/completed") {
          const result = completed.safeParse(message.params);
          if (result.success && result.data.loginId === this.loginId) {
            this.login = null; this.loginId = "";
            if (!result.data.success) this.error = "El acceso no se completó. Volvé a conectar con ChatGPT.";
          }
        }
      } catch { this.close(); }
      newline = this.buffer.indexOf("\n");
    }
  }

  async request(method: string, params: object): Promise<unknown> {
    if (this.closed) throw failure();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.close(), LOGIN_MS);
    this.timer.unref();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(failure()); this.close(); }, REQUEST_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
    });
  }

  async initialize() {
    await this.request("initialize", { clientInfo: { name: "delta_ai_studio", title: STUDIO_NAME, version: "0.1.0" }, capabilities: {} });
    this.child.stdin.write(`${JSON.stringify({ method: "initialized", params: {} })}\n`);
  }

  async read(): Promise<CodexState> {
    if (this.login && Date.parse(this.login.vence) <= Date.now()) await this.cancel();
    const account = accountResponse.parse(await this.request("account/read", { refreshToken: false })).account;
    const connected = account?.type === "chatgpt";
    const models: CodexModel[] = [];
    if (connected) {
      let cursor: string | undefined;
      for (let page = 0; page < 10; page++) {
        const response = modelPage.parse(await this.request("model/list", { includeHidden: false, limit: 100, cursor }));
        for (const raw of response.data) {
          const model = codexModelSchema.safeParse(raw);
          if (model.success) models.push(model.data);
        }
        if (!response.nextCursor) break;
        cursor = response.nextCursor;
      }
      this.login = null; this.loginId = "";
    }
    return { conectado: connected, modelos: models, plan: account?.planType ?? null, login: this.login, error: this.error };
  }

  async start(flow: "navegador" | "codigo" = "navegador") {
    const current = await this.read();
    if (current.conectado || this.login) return;
    let type = "chatgpt";
    if (flow === "codigo") type = "chatgptDeviceCode";
    const response = z.union([deviceLogin, browserLogin]).parse(await this.request("account/login/start", { type }).catch(() => {
      throw new ApiError(409, "CODEX_LOGIN_UNAVAILABLE", "No se pudo iniciar el acceso de ChatGPT. Revisá la conexión y volvé a intentarlo.");
    }));
    let address: string;
    let code = "";
    if (response.type === "chatgpt") address = response.authUrl;
    else { address = response.verificationUrl; code = response.userCode; }
    const url = new URL(address);
    const hosts = ["auth.openai.com"];
    if (response.type === "chatgpt") hosts.push("chatgpt.com");
    if (url.protocol !== "https:" || !hosts.includes(url.hostname)) { this.close(); throw failure(); }
    this.error = null; this.loginId = response.loginId;
    this.login = { url: url.href, codigo: code, vence: new Date(Date.now() + LOGIN_MS).toISOString() };
  }

  async cancel() {
    if (this.loginId) await this.request("account/login/cancel", { loginId: this.loginId });
    this.loginId = ""; this.login = null; this.error = null;
  }

  async logout() {
    await this.cancel();
    await this.request("account/logout", {});
    this.error = null;
  }

  close() {
    if (this.closed) return;
    this.closed = true; clearTimeout(this.timer);
    for (const task of this.pending.values()) { clearTimeout(task.timer); task.reject(failure()); }
    this.pending.clear();
    this.child.stdin.end();
    if (this.child.pid) stopCodexProcess(this.child.pid);
    this.onClose();
  }
}

export async function codexConnection(studioId: string): Promise<CodexConnection> {
  const existing = sessions.get(studioId);
  if (existing) return existing;
  if (sessions.size >= 16) throw new ApiError(429, "CODEX_CONNECTION_LIMIT", "Hay demasiadas conexiones de Codex abiertas. Reintentá en unos minutos.");
  const opening = (async () => {
    await mkdir(studioCodexHome(studioId), { recursive: true, mode: 0o700 });
    const home = await privateCodexHome(studioId);
    if (!home) throw failure();
    const connection = new CodexConnection(home, () => sessions.delete(studioId));
    try { await connection.initialize(); return connection; }
    catch (error) { connection.close(); throw error; }
  })();
  sessions.set(studioId, opening);
  try { return await opening; }
  catch (error) { sessions.delete(studioId); throw error; }
}
