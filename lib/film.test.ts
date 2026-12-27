import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { finishFilm, generateFilm, recipe, waitForShot } from "./film";
import { createOwnershipToken } from "./session";
import { ENDPOINTS } from "./config";
import { POST as storyboard } from "@/app/api/pipeline/storyboard/route";
import { POST as audio } from "@/app/api/pipeline/audio/route";
import { POST as image } from "@/app/api/pipeline/image/route";
import { POST as video } from "@/app/api/pipeline/video/route";
import { POST as poll } from "@/app/api/pipeline/video/poll/route";
import { POST as finish } from "@/app/api/pipeline/finish/route";

const visitor = new Headers({ Authorization: "Bearer sk-or-offline-visitor", "Content-Type": "application/json" });
const events = { step() {}, story() {}, still() {}, clip() {}, voice() {}, result() {} };

test("a brief goes through four visitor calls once, then a free, owner-only MP4 edit", async t => {
  const routes: Record<string, typeof storyboard> = { storyboard, audio, image, video, "video/poll": poll, finish };
  const paid: string[] = [];
  const script = "A paper bird flies into winter.";
  const url = ENDPOINTS.videos + "/fixture";
  let cookie = "";
  t.mock.method(globalThis, "fetch", async (target: string | URL, init: RequestInit) => {
    const path = String(target);
    const headers = new Headers(init.headers);
    if (path.startsWith("/api/pipeline/")) {
      headers.set("cookie", cookie);
      const response = await routes[path.slice("/api/pipeline/".length)](
        new Request("https://studio.example" + path, { ...init, headers }));
      cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      return response;
    }
    if (path.includes("/models")) return Response.json({ data: [] });
    assert.equal(headers.get("authorization"), visitor.get("authorization"));
    if (path === url) return Response.json({ id: "fixture", status: "completed", unsigned_urls: [url + "/content"] });
    if (path === url + "/content") return new Response(new Uint8Array(await readFile("public/sample/silent.mp4")));
    const body = JSON.parse(String(init.body));
    paid.push(body.model);
    if (path === ENDPOINTS.chat) {
      assert.match(body.messages[1].content[0].text, /paper bird/);
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        title: "Snow", visualPrompt: "paper bird", motionPrompt: "it flies", narrationScript: script,
      }) } }] });
    }
    if (path === ENDPOINTS.speech) {
      assert.equal(body.input, script);
      return new Response(new Uint8Array(await readFile("public/sample/kokoro.mp3")), { headers: { "Content-Type": "audio/mpeg" } });
    }
    if (path === ENDPOINTS.images) {
      assert.equal(body.prompt, "paper bird");
      return Response.json({ data: [{ b64_json: (await readFile("public/sample/seed.jpg")).toString("base64") }] });
    }
    assert.equal(path, ENDPOINTS.videos);
    assert.equal(body.generate_audio, false);
    assert.equal(body.prompt, "it flies");
    return Response.json({ id: "fixture", polling_url: url, status: "pending" });
  });
  const sources = await generateFilm("a paper bird", visitor, events);
  await waitForShot(sources, visitor, events);
  const film = await finishFilm(sources, visitor);
  const bytes = Buffer.from(await (await import("node:buffer")).resolveObjectURL(film)!.arrayBuffer());
  URL.revokeObjectURL(film);
  for (const marker of ["ftyp", "avc1", "mp4a"]) assert.ok(bytes.includes(marker));
  cookie = "";
  await assert.rejects(finishFilm(sources, visitor), /Unknown clip/);
  assert.deepEqual(paid, [recipe.storyboard, recipe.audio, recipe.image, recipe.video]);
});

test("no sign-in, demo fallback, long narration or failed call can trigger another purchase", async t => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ telemetry: { demo: true } }));
  await assert.rejects(generateFilm("idea", new Headers(), events), /Connect/);
  assert.equal(mock.mock.callCount(), 0);
  await assert.rejects(generateFilm("idea", visitor, events), /Live generation/);
  mock.mock.mockImplementation(async () => Response.json({ telemetry: { demo: false }, storyboard: { narrationScript: "word ".repeat(15) } }));
  await assert.rejects(generateFilm("idea", visitor, events), /too much/);
  mock.mock.mockImplementation(async () => new Response(null, { status: 502 }));
  await assert.rejects(generateFilm("idea", visitor, events), /confirm/);
  assert.equal(mock.mock.callCount(), 3);
});

test("unverified visitor keys never reach export body parsing", async t => {
  const poll = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  for (const key of ["sk-or-offline-a", "sk-or-offline-b"]) {
    const request = new Request("https://studio.example/api/pipeline/finish", {
      method: "POST",
      headers: {
        authorization: "Bearer " + key,
        cookie: "oks_session=oks_test",
        "X-Clip-Id": "fixture",
        "X-Clip-Token": createOwnershipToken("fixture", "oks_test", key),
        "X-Clip-Poll": ENDPOINTS.videos + "/fixture",
      },
      body: "invalid",
    });
    assert.equal((await finish(request)).status, 502);
    assert.equal(request.bodyUsed, false);
  }
  assert.equal(poll.mock.callCount(), 2);
});
