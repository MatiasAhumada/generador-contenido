import { appendFile } from "node:fs/promises";
import { join } from "node:path";

if (process.argv.includes("status")) {
  process.stdout.write("Logged in using ChatGPT\n");
} else {
  let prompt = "";
  for await (const chunk of process.stdin) prompt += chunk;
  await appendFile(join(process.env.CODEX_HOME, "calls.jsonl"), JSON.stringify(process.argv.slice(2)) + "\n");
  if (!prompt.includes("without-search")) process.stdout.write(JSON.stringify({ type: "item.completed", item: { type: "web_search", query: "test research" } }) + "\n");
  process.stdout.write(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify({ ready: true }) } }) + "\n");
}
