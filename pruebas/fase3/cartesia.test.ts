import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { parseVoiceStream } from "../../src/server/providers/cartesia";
import { encodeWav, wavPcm } from "../../src/server/pipeline/audio";

test("Cartesia SSE une PCM fragmentado y conserva marcas de palabra", async () => {
  const pcm = Buffer.alloc(8820);
  const frames = [
    `data: ${JSON.stringify({ type: "chunk", data: pcm.toString("base64") })}\r\n\r\n`,
    `data: ${JSON.stringify({ type: "timestamps", word_timestamps: { words: ["hola"], start: [0], end: [0.09] } })}\n\n`,
    'data: {"type":"done","done":true}\n\n',
  ];
  const joined = frames.join("");
  const voice = await parseVoiceStream(Readable.from([joined.slice(0, 13), joined.slice(13, 512), joined.slice(512)]), "hola");
  assert.deepEqual(voice.marks, [{ w: "hola", s: 0, e: 0.09 }]);
  assert.equal(voice.estimated, false);
  assert.deepEqual(wavPcm(encodeWav(voice.pcm)), pcm);
  await assert.rejects(parseVoiceStream(Readable.from(frames.slice(0, 2)), "hola"));
});
