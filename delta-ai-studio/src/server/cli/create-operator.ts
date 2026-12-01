import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { StringDecoder } from "node:string_decoder";
import { stdin, stdout } from "node:process";
import { getPrisma } from "@/lib/prisma";
import { createFirstOperator } from "@/server/services/operator-account.service";

async function readHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("La contraseña requiere una terminal interactiva.");
  const originalRawMode = stdin.isRaw;
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise<string>((resolve, reject) => {
    const decoder = new StringDecoder("utf8");
    let value = "";
    const finish = (error?: Error) => {
      stdin.off("data", receive);
      stdin.setRawMode(originalRawMode);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const receive = (chunk: Buffer) => {
      for (const character of decoder.write(chunk)) {
        if (character === "\u0003") {
          finish(new Error("Operación cancelada."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        if (character >= " " && character !== "\u007f") value += character;
      }
    };
    stdin.on("data", receive);
  });
}

async function main(): Promise<void> {
  const terminal = createInterface({ input: stdin, output: stdout });
  let username: string;
  let displayName: string;
  try {
    username = await terminal.question("Usuario inicial: ");
    displayName = await terminal.question("Nombre visible: ");
  } finally {
    terminal.close();
  }
  const password = await readHidden("Contraseña (mínimo 12 caracteres): ");
  const confirmation = await readHidden("Repetí la contraseña: ");
  if (password !== confirmation) throw new Error("Las contraseñas no coinciden.");
  const created = await createFirstOperator({ username, displayName, password });
  console.log(JSON.stringify({ creado: true, ...created }));
}

try {
  await main();
} catch {
  console.error("No se pudo crear el operador inicial. Revisá la conexión, que la base esté vacía y los datos ingresados.");
  process.exitCode = 1;
} finally {
  await getPrisma().$disconnect().catch(() => {});
}
