import assert from "node:assert/strict";
import { test } from "node:test";
import { revisionGuard, WorkerRevisionChanged } from "@/server/worker/revision";
test("worker obsoleto rechaza tomar otro trabajo; revisión actual continúa", async () => {
  await assert.doesNotReject(revisionGuard("current", async () => "current")());
  await assert.rejects(revisionGuard("old", async () => "new")(), WorkerRevisionChanged);
});
