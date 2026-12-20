import { readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
if (args[0] === "login") {
  process.stdout.write("Logged in using ChatGPT\n");
} else {
  process.stdin.resume();
  process.stdin.on("end", () => {
    const mode = readFileSync(join(process.env.CODEX_HOME, "failure-mode"), "utf8");
    const schemaIndex = args.indexOf("--output-schema");
    if (schemaIndex < 0) throw new Error("Missing structured output schema");
    const schema = JSON.parse(readFileSync(args[schemaIndex + 1], "utf8"));
    const cameras = schema.properties.bloques.items.properties.camara.enum;
    if (JSON.stringify(cameras) !== JSON.stringify(["acercar", "alejar", "panorama"])) throw new Error("Invalid camera enum");
    if (JSON.stringify(schema).includes('"format":"uri"') || mode === "schema-rejected") {
      process.stderr.write("Invalid schema for response_format: 'uri' is not a supported format. synthetic-private-token-never-public\n");
      process.exitCode = 1;
      return;
    }
    if (mode === "provider") {
      process.stderr.write("synthetic-private-token-never-public\n");
      process.exitCode = 7;
      return;
    }
    process.stdout.write(JSON.stringify({ type: "item.completed", item: { type: "web_search" } }) + "\n");
    let text = JSON.stringify({ broken: "synthetic-private-token-never-public" });
    if (mode === "json") text = "synthetic-private-token-never-public";
    if (mode === "valid" || mode === "camera") {
      const plan = JSON.parse(readFileSync(join(process.env.CODEX_HOME, "valid-plan.json"), "utf8"));
      if (mode === "camera") for (const block of plan.bloques) block.camara = "invalid-camera";
      text = JSON.stringify(plan);
    }
    process.stdout.write(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text } }) + "\n");
  });
}
