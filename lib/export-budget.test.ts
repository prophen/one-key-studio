import assert from "node:assert/strict";
import test from "node:test";
import { enforceLiveRateLimit, limitExportAttempts } from "./rate-limit";

test("export parsing has an independent per-client budget", () => {
  const request = (ip: string) => new Request("https://studio.example/api/pipeline/finish", {
    headers: { "x-real-ip": ip },
  });
  const client = request("192.0.2.1");
  for (let attempt = 0; attempt < 20; attempt++) {
    assert.equal(limitExportAttempts(client), null);
  }
  assert.equal(limitExportAttempts(client)?.status, 429);
  assert.equal(limitExportAttempts(request("192.0.2.2")), null);
  assert.equal(enforceLiveRateLimit(client), null);
});
