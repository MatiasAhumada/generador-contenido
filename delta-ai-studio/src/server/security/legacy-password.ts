import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const HASH_FORMAT = /^scrypt\$32768\$8\$1\$([0-9a-f]{32})\$([0-9a-f]{128})$/i;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
const KEY_BYTES = 64;
const DUMMY_HASH = `scrypt$32768$8$1$${"00".repeat(16)}$${"00".repeat(KEY_BYTES)}`;

export function isLegacyPasswordHash(value: string): boolean {
  return HASH_FORMAT.test(value);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, SCRYPT_OPTIONS, (error, derived) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derived);
    });
  });
  return `scrypt$32768$8$1$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyLegacyPassword(password: string, hash?: string): Promise<boolean> {
  const parts = HASH_FORMAT.exec(hash ?? DUMMY_HASH);
  if (!parts) return false;

  const salt = Buffer.from(parts[1], "hex");
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, SCRYPT_OPTIONS, (error, derived) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derived);
    });
  });

  return Boolean(hash) && timingSafeEqual(key, Buffer.from(parts[2], "hex"));
}
