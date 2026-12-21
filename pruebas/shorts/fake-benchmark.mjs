import { appendFile } from "node:fs/promises";
import { join } from "node:path";

const args = process.argv.slice(2);
if (args.includes("status")) {
  console.log("Logged in using ChatGPT");
} else {
  process.stdin.resume();
  await appendFile(join(process.env.CODEX_HOME, "calls"), JSON.stringify(args) + "\n");
  const model = args[args.indexOf("--model") + 1];
  if (model === "gpt-quota" || model === "gpt-retired") {
    if (model === "gpt-quota") console.error("quota");
    else console.error("model_not_found");
    process.exitCode = 1;
  } else {
    let text = JSON.stringify({ gancho: "A", desarrollo: "B", cierre: "C" });
    if (model === "gpt-broken") text = "{";
    console.log(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text } }));
    let output_tokens = 50;
    if (model === "gpt-plus") output_tokens = 100;
    console.log(JSON.stringify({ type: "turn.completed", usage: { input_tokens: 100, output_tokens } }));
  }
}
