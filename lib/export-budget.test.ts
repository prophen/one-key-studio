import assert from "node:assert/strict";
import test from "node:test";
import { enforceLiveRateLimit, limitExportAttempts, parseExport } from "./rate-limit";

test("export parsing has an independent per-client budget", () => {
  const client = "visitor-one";
  for (let attempt = 0; attempt < 20; attempt++) {
    assert.equal(limitExportAttempts(client), null);
  }
  assert.equal(limitExportAttempts(client)?.status, 429);
  assert.equal(limitExportAttempts("visitor-two"), null);
  assert.equal(enforceLiveRateLimit(new Request("https://studio.example")), null);
});

test("rotating visitor keys cannot allocate unlimited buffers and failures release slots", async () => {
  const gate = Promise.withResolvers<void>();
  const pending = Array.from({ length: 8 }, (_, index) =>
    parseExport(String(index), () => gate.promise));
  const busy = await parseExport("another", async () => assert.fail("unexpected parse"));
  assert.equal(busy.status, 503);
  gate.resolve();
  await Promise.all(pending);
  await assert.rejects(parseExport("broken", async () => { throw new Error("bad body"); }));
  assert.equal(await parseExport("another", async () => "ok"), "ok");
});
