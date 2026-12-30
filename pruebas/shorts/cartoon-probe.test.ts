import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { probePose, renderCartoonProbe } from "@/server/pipeline/cartoon-probe";

test("cortes y gesto siguen las marcas simuladas", () => {
  assert.deepEqual([0, .99, 1, 1.99, 2, 2.99].map(t => probePose(t).shot), [0,0,1,1,2,2]);
  assert.equal(probePose(1).caption, "¡Mirá!");
  assert.deepEqual([.5, 1.5, 2.5].map(t => probePose(t).lift), [0,1,0]);
  assert.throws(() => probePose(3));
});

test("piloto bloqueado salvo exportación muda repetible y cancelación limpia", async () => {
  const dir = await mkdtemp(join(process.cwd(), ".probe-"));
  const fps = 24;
  try {
    const controller = new AbortController();
    await assert.rejects(renderCartoonProbe(dir, 0, controller.signal), RangeError);
    let digest = "";
    for (const run of [1,2]) {
      const start = performance.now();
      const video = await renderCartoonProbe(dir, fps, controller.signal);
      assert.deepEqual(await readdir(dir), []);
      const hash = createHash("sha256").update(video).digest("hex");
      console.info({ run, hash, ms: Math.round(performance.now()-start), nodeRSS: process.memoryUsage().rss });
      if (run === 2) assert.equal(hash, digest);
      digest = hash;
      const file = join(dir, "check.mp4");
      await writeFile(file, video);
      const streams = execFileSync("ffprobe", ["-v","error","-count_frames","-show_entries",
        "stream=codec_type,duration,nb_read_frames,r_frame_rate","-of","csv=p=0",file], { encoding:"utf8" });
      assert.equal(streams.trim(), "video,24/1,3.000000,72");
      const width = 540;
      const size = width * 960;
      const frames = execFileSync("ffmpeg", ["-v","error","-i",file,"-pix_fmt","gray","-f","rawvideo","-"],
        { maxBuffer: size * 73 });
      const cuts = [];
      for (let f = 0; f < 72; f++) {
        const offset = f * size;
        const caption = frames.subarray(offset + 800*width, offset + 860*width);
        assert.ok(caption.filter(value => value > 220).length > 500);
        if (!f) continue;
        let changed = 0;
        for (let i = offset; i < offset + width*780; i += 4) {
          if (Math.abs(frames[i] - frames[i-size]) > 18) changed++;
        }
        if (changed > 12000) cuts.push(f);
        if (f === 28) assert.ok(changed > 200);
      }
      console.info({streams: streams.trim(), cuts});
      assert.deepEqual(cuts,[24,48]);
      await rm(file);
    }
    await assert.rejects(renderCartoonProbe(dir, fps, controller.signal, frame => {
      if (frame === 2) controller.abort();
    }), { name: "AbortError" });
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive:true, force:true }); }
});
