import assert from "node:assert/strict";
import test from "node:test";
import { GET as status } from "@/app/api/status/route";
import { POST as storyboard } from "@/app/api/pipeline/storyboard/route";
import { POST as image } from "@/app/api/pipeline/image/route";
import { POST as video } from "@/app/api/pipeline/video/route";
import { POST as audio } from "@/app/api/pipeline/audio/route";
import { ENDPOINTS } from "@/lib/config";

const visitor = "sk-or-offline-visitor";
const server = "sk-or-offline-server";
const brief = "A paper boat";

function request(body: object, key = "") {
  return new Request("https://studio.example/api/pipeline", {
    method: "POST",
    headers: key ? { Authorization: "Bearer " + key } : {},
    body: JSON.stringify(body),
  });
}

const env = process.env;
test.afterEach(() => { process.env = env; });
test.beforeEach(() => {
  process.env = { ...env, OPENROUTER_API_KEY: server, OPENROUTER_DEMO_MODE: "false" };
});

test("no shared billing, even with an environment key", async (t) => {
  const network = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected fetch"));
  const data = { demoMode: false, brief, prompt: brief, input: brief, imageUrl: "https://studio.example/image" };
  for (const route of [storyboard, image, video, audio]) {
    assert.equal((await route(request(data))).status, 401);
    assert.equal((await route(request(data, "placeholder"))).status, 401);
  }
  assert.equal((await (await status()).json()).demoDefault, true);
  const demo = await storyboard(request({ brief }, visitor));
  assert.equal((await demo.json()).telemetry.demo, true);
  process.env.OPENROUTER_DEMO_MODE = "true";
  assert.equal((await (await status()).json()).liveAvailable, false);
  const forced = await storyboard(request(data, visitor));
  assert.equal((await forced.json()).telemetry.demo, true);
  assert.equal(network.mock.callCount(), 0);
});

test("live routes forward only each caller's key; public catalogs are anonymous", async (t) => {
  const seen = new Map<string, string | null>();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get("authorization");
    if (url.includes("/models")) {
      assert.equal(auth, null);
      return Response.json({ data: [] });
    }
    seen.set(url, auth);
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.doesNotMatch(String(init.body), /sk-or-/);
    if (url === ENDPOINTS.chat) {
      const content = JSON.stringify({ title: brief, visualPrompt: brief, motionPrompt: brief, narrationScript: brief });
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (url === ENDPOINTS.images) return Response.json({ data: [{ url: "https://studio.example/image" }] });
    assert.equal(url, ENDPOINTS.speech);
    return Response.json({ url: "https://studio.example/audio" });
  });
  const data = { demoMode: false, brief, input: brief, prompt: brief };
  const responses = await Promise.all([
    storyboard(request(data, visitor)),
    image(request(data, visitor + "-two")),
    audio(request(data, visitor + "-three")),
  ]);
  for (const response of responses) {
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.telemetry.demo, false);
    assert.doesNotMatch(JSON.stringify(result), /sk-or-/);
  }
  assert.equal(seen.get(ENDPOINTS.chat), "Bearer " + visitor);
  assert.equal(seen.get(ENDPOINTS.images), "Bearer " + visitor + "-two");
  assert.equal(seen.get(ENDPOINTS.speech), "Bearer " + visitor + "-three");
});

test("400s identify the failed stage without leaking provider text or retrying", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { message: "Unsupported aspect_ratio: " + visitor } }, { status: 400 }),
  );
  const response = await image(request({ prompt: brief, demoMode: false }, visitor));
  assert.equal(response.status, 400);
  const { error } = await response.json();
  assert.match(error, /^Keyframe: .*400.*aspect ratio/);
  assert.doesNotMatch(error, /sk-or-/);
  assert.equal(network.mock.callCount(), 1);
});

test("provider errors cannot echo credentials", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ error: visitor }, { status: 401 }));
  const response = await storyboard(request({ brief, demoMode: false }, visitor));
  assert.equal(response.status, 401);
  assert.doesNotMatch(await response.text(), /sk-or-/);
});
