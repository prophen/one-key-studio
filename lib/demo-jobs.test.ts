import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { POST as poll } from "@/app/api/pipeline/video/poll/route";

test("a fresh server can poll another process's public demo clip", async (t) => {
  const job = JSON.parse(execFileSync(process.execPath, [
    "--import", "tsx", "-e",
    'console.log(JSON.stringify(require("./lib/demo-jobs.ts").createDemoJob("studio/custom")))',
  ], { encoding: "utf8" }));
  const now = t.mock.method(Date, "now", () => job.createdAt);
  function check(body: object) {
    return poll(new Request("https://studio.example/api/pipeline/video/poll", {
      method: "POST", body: JSON.stringify(body),
    }));
  }

  const pollingUrl = "demo://" + job.id;
  assert.equal((await (await check({ pollingUrl })).json()).status, "pending");
  now.mock.mockImplementation(() => job.createdAt + 900);
  assert.equal((await (await check({ jobId: job.id })).json()).status, "in_progress");
  now.mock.mockImplementation(() => job.createdAt + 2200);
  const result = await check({ jobId: job.id, pollingUrl });
  assert.equal(result.status, 200);
  const clip = await result.json();
  assert.equal(clip.progress, 100);
  assert.equal(clip.status, "completed");
  assert.equal(clip.playableUrl, "/demo/clip.mp4");
  assert.equal(clip.telemetry.demo, true);
  assert.equal(clip.telemetry.model, "studio/custom");
  assert.equal((await check({ jobId: "demo-vid-invalid" })).status, 404);
});
