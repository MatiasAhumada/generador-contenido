import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { openSecret, sealSecret } from "../../src/server/security/provider-secret";

test("la clave cifrada queda vinculada a su estudio y proveedor", () => {
  const previous = process.env.STUDIO_SECRET_KEY;
  process.env.STUDIO_SECRET_KEY = randomBytes(32).toString("base64");
  try {
    const first = sealSecret("synthetic-key", "studioA", "cartesia");
    assert.notEqual(first, sealSecret("synthetic-key", "studioA", "cartesia"));
    assert.equal(openSecret(first, "studioA", "cartesia"), "synthetic-key");
    assert.throws(() => openSecret(first, "studioB", "cartesia"));
    assert.throws(() => openSecret(first, "studioA", "openrouter"));
    process.env.STUDIO_SECRET_KEY = randomBytes(32).toString("base64");
    assert.throws(() => openSecret(first, "studioA", "cartesia"));
  } finally {
    if (previous === undefined) delete process.env.STUDIO_SECRET_KEY;
    else process.env.STUDIO_SECRET_KEY = previous;
  }
});
