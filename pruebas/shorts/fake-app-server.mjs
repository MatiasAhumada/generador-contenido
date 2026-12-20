import { createInterface } from "node:readline";
import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";

let connected = false;
let pending = false;
let reads = 0;
let loginCount = 0;
let loginId = "";
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
createInterface({ input: process.stdin }).on("line", (line) => {
  const message = JSON.parse(line);
  appendFileSync(join(process.env.CODEX_HOME, "rpc-calls.jsonl"), `${JSON.stringify(message)}\n`);
  if (!message.id) return;
  let result = {};
  if (message.method === "account/read") {
    if (pending && ++reads >= 2) {
      connected = true; pending = false;
      send({ method: "account/login/completed", params: { loginId, success: true, error: null } });
    }
    result = { account: connected ? { type: "chatgpt", email: "private@example.test", planType: "plus" } : null, requiresOpenaiAuth: true };
  }
  if (message.method === "account/login/start") {
    pending = true; reads = 0; loginId = `test-login-${++loginCount}`;
    let verificationUrl = "https://auth.openai.com/codex/device";
    if (existsSync(join(process.env.CODEX_HOME, "bad-auth-url"))) verificationUrl = "https://untrusted.example/device";
    if (message.params.type === "chatgpt") result = { type: "chatgpt", loginId, authUrl: verificationUrl.replace("/codex/device", "/oauth/authorize") };
    else result = { type: "chatgptDeviceCode", loginId, verificationUrl, userCode: "TEST-1234" };
  }
  if (message.method === "account/login/cancel") {
    const canceled = loginId;
    pending = false; result = { status: "canceled" };
    setTimeout(() => send({ method: "account/login/completed", params: { loginId: canceled, success: false, error: "cancelled" } }), 30);
  }
  if (message.method === "account/logout") connected = false;
  if (message.method === "model/list") result = { data: [
    { id: "gpt-6.2-sol", model: "gpt-6.2-sol", displayName: "GPT-6.2 Sol", description: "Test", defaultReasoningEffort: "ultra", isDefault: true,
      supportedReasoningEfforts: [{ reasoningEffort: "high", description: "High" }, { reasoningEffort: "ultra", description: "Ultra" }] },
  ], nextCursor: null };
  send({ id: message.id, result });
});
