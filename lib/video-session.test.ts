import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import test from "node:test";
import { POST as submit } from "@/app/api/pipeline/video/route";
import { POST as poll } from "@/app/api/pipeline/video/poll/route";
import { GET as play } from "@/app/api/pipeline/video/proxy/route";
import { ENDPOINTS } from "@/lib/config";
import { sessionCookie } from "@/lib/session";

const authorization = "Bearer sk-or-offline-fixture";
const origin = "https://studio.example";

function post(body: object, cookie = "") {
  return new Request(origin + "/api/pipeline/video", {
    method: "POST", headers: { authorization, cookie }, body: JSON.stringify({ ...body, demoMode: false }),
  });
}

function browserCookies(responses: Response[]) {
  const jar = new Map<string, string>();
  for (const response of responses) {
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0];
      jar.set(pair.split("=")[0], pair);
    }
  }
  return [...jar.values()].join("; ");
}

test("session cookies are Secure only on HTTPS", () => {
  assert.doesNotMatch(sessionCookie("oks_local"), /Secure/);
  assert.match(sessionCookie("oks_local", true), /; Secure$/);
});

test("live video embeds the signed OpenRouter keyframe once without sharing credentials", async (t) => {
  const frame = await readFile("public/sample/flash.jpg");
  const imageUrl = "https://storage.googleapis.com/openrouter-generated-media-us/v1/frame.jpg?signature=fixture";
  let downloads = 0;
  let submissions = 0;
  t.mock.method(globalThis, "fetch", async (input: URL | string, init: RequestInit) => {
    const url = String(input);
    if (url.includes("/models")) return Response.json({ data: [] });
    if (url === imageUrl) {
      downloads++;
      assert.equal(new Headers(init.headers).get("authorization"), null);
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      return new Response(new Uint8Array(frame), {
        headers: { "content-type": "image/jpeg", "content-length": String(frame.length) },
      });
    }
    assert.equal(url, ENDPOINTS.videos);
    submissions++;
    assert.equal(new Headers(init.headers).get("authorization"), authorization);
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, "google/veo-3.1-lite");
    assert.equal(body.duration, 4);
    assert.equal(body.resolution, "720p");
    assert.equal(body.generate_audio, false);
    assert.equal(body.frame_images[0].frame_type, "first_frame");
    assert.ok(body.frame_images[0].image_url.url === "data:image/jpeg;base64," + frame.toString("base64"));
    assert.doesNotMatch(String(init.body), /signature=fixture/);
    return Response.json({ id: "clip", polling_url: url + "/clip" });
  });
  const result = await submit(post({ prompt: "Rain", imageUrl }));
  assert.equal(result.status, 200);
  assert.equal(downloads, 1);
  assert.equal(submissions, 1);
});

test("video rejection names the stage and never retries or echoes inputs", async (t) => {
  const imageUrl = "https://storage.googleapis.com.example.org/openrouter-generated-media-us/v1/frame.jpg";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    if (String(input).includes("/models")) return Response.json({ data: [] });
    calls.push(String(input));
    return Response.json({ error: { message: "Invalid frame_images: " + imageUrl } }, { status: 400 });
  });
  const response = await submit(post({ prompt: "Rain", imageUrl }));
  assert.equal(response.status, 400);
  const { error } = await response.json();
  assert.match(error, /^Video: .*400.*first frame/);
  assert.doesNotMatch(error, /https:/);
  assert.deepEqual(calls, [ENDPOINTS.videos]);
});

test("Veo 4s 720p accepts a chunked first frame and reports only safe rejection details", async (t) => {
  const imageUrl = "https://storage.googleapis.com/openrouter-generated-media-us/v1/frame.jpg?signature=private";
  const frame = await readFile("public/sample/flash.jpg");
  const warnings: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => warnings.push(args));
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async (input: URL | string, init: RequestInit) => {
    if (String(input).includes("/models")) return Response.json({ data: [] });
    if (String(input) === imageUrl) {
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(frame.subarray(0, 1024));
          controller.enqueue(frame.subarray(1024));
          controller.close();
        },
      }), { headers: { "content-type": "image/jpeg" } });
    }
    attempts++;
    assert.equal(String(input), ENDPOINTS.videos);
    const body = JSON.parse(String(init.body));
    assert.ok(body.frame_images[0].image_url.url === "data:image/jpeg;base64," + frame.toString("base64"));
    return Response.json({ error: {
      message: "Provider returned error",
      metadata: { raw: "ZDR enforced: " + imageUrl + authorization + body.prompt },
    } }, { status: 400 });
  });
  const result = await submit(post({ model: "google/veo-3.1-lite", duration: 4, resolution: "720p", prompt: "FictionalRain", imageUrl }));
  assert.equal(attempts, 1);
  assert.equal(result.status, 400);
  const { error } = await result.json();
  assert.match(error, /Zero Data Retention/);
  assert.equal(warnings.length, 1);
  assert.doesNotMatch(JSON.stringify({ warnings, error }), /private|FictionalRain|sk-or-|https:/);
});

test("oversized chunked frames stop before submission", async (t) => {
  const imageUrl = "https://storage.googleapis.com/openrouter-generated-media-us/v1/large.jpg";
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    if (String(input).includes("/models")) return Response.json({ data: [] });
    requests.push(String(input));
    return new Response(new Uint8Array(10 * 1024 * 1024 + 1), { headers: { "content-type": "image/jpeg" } });
  });
  const response = await submit(post({ prompt: "Rain", imageUrl }));
  assert.equal(response.status, 400);
  assert.deepEqual(requests, [imageUrl]);
});

test("compare the Veo submission with the recorded successful sample, without generation", async (t) => {
  const sample = JSON.parse(await readFile("lib/sea-of-stars.json", "utf8"))[3];
  const frame = await readFile("public/sample/seed.jpg");
  assert.equal(createHash("sha256").update(frame).digest("hex"), sample.firstFrameSha256);
  const imageUrl = "data:image/jpeg;base64," + frame.toString("base64");
  sample.body.frame_images[0].image_url.url = imageUrl;
  const expected = { ...sample.body };
  // Studio uses automatic routing rather than the sample's explicit Vertex pin.
  delete expected.provider;
  let submissions = 0;
  const warnings: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => warnings.push(args));
  t.mock.method(globalThis, "fetch", async (input: URL | string, init: RequestInit) => {
    if (String(input).includes("/models")) return Response.json({ data: [] });
    submissions++;
    assert.equal(String(input), ENDPOINTS.videos);
    const actual = JSON.parse(String(init.body));
    assert.ok(actual.frame_images[0].image_url.url === imageUrl);
    actual.frame_images[0].image_url.url = expected.frame_images[0].image_url.url = "[checked]";
    assert.deepEqual(actual, expected);
    return Response.json({ error: {
      message: "Provider returned error",
      metadata: { error_type: "invalid_image", provider_code: "private-fixture" },
    } }, { status: 400 });
  });
  const result = await submit(post({
    prompt: sample.body.prompt, model: "google/veo-3.1-lite", imageUrl: "/sample/seed.jpg",
    duration: 4, resolution: "720p", aspectRatio: "16:9",
  }));
  assert.equal(submissions, 1);
  assert.equal(result.status, 400);
  const { error } = await result.json();
  assert.match(error, /decode the keyframe/);
  assert.doesNotMatch(JSON.stringify({ warnings, error }), /private-fixture|base64|sk-or-/);
});

test("unexplained video 400s offer local edits without Activity, retries or private details", async (t) => {
  const warnings: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => warnings.push(args));
  const replies = [
    new Response(null, { status: 400 }),
    new Response("private-fixture", { status: 400 }),
    Response.json({ error: { message: "private-fixture", metadata: { error_type: "unknown" } } }, { status: 400 }),
  ];
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    if (String(input).includes("/models")) return Response.json({ data: [] });
    assert.equal(String(input), ENDPOINTS.videos);
    return replies[attempts++];
  });
  for (let i = 0; i < replies.length; i++) {
    const response = await submit(post({ prompt: "Rain", imageUrl: origin + "/frame.png" }));
    assert.equal(response.status, 400);
    const { error } = await response.json();
    assert.match(error, /400.*unknown.*keyframe.*motion prompt.*credits/);
    assert.doesNotMatch(error, /Activity|private-fixture/i);
    assert.equal(attempts, i + 1);
  }
  assert.doesNotMatch(JSON.stringify(warnings), /private-fixture|sk-or-/);
});

test("expired frames stop before a paid submission", async (t) => {
  const imageUrl = "https://storage.googleapis.com/openrouter-generated-media-eu/v1/expired";
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    if (String(input).includes("/models")) return Response.json({ data: [] });
    requests.push(String(input));
    return new Response(null, { status: 403 });
  });
  const response = await submit(post({ prompt: "Rain", imageUrl }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /fresh keyframe/);
  assert.deepEqual(requests, [imageUrl]);
});

test("parallel first clips and later clips remain playable in the same browser", async (t) => {
  const clip = await readFile("public/demo/clip.mp4");
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env = { ...env, OPENROUTER_API_KEY: "offline-fixture", OPENROUTER_DEMO_MODE: "false" };
  const jobs = new Map<string, string>();
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/models") || url === ENDPOINTS.chatModels) return Response.json({ data: [] });
    assert.equal(new Headers(init?.headers).get("authorization"), authorization);
    if (url === ENDPOINTS.videos) {
      const id = "clip-" + jobs.size;
      const polling_url = url + "/" + id;
      jobs.set(polling_url, id);
      return Response.json({ id, polling_url, status: "pending" });
    }
    if (jobs.has(url)) {
      return Response.json({ id: jobs.get(url), status: "completed", unsigned_urls: [url + "/content"] });
    }
    assert.ok(url.endsWith("/content") && jobs.has(url.slice(0, -8)));
    assert.equal(new Headers(init?.headers).get("range"), "bytes=0-31");
    return new Response(clip.subarray(0, 32), {
      status: 206, headers: { "Content-Type": "video/mp4", "Content-Range": "bytes 0-31/" + clip.length },
    });
  });

  async function start(cookie = "") {
    const response = await submit(post({ prompt: "Fireflies", imageUrl: origin + "/frame.png" }, cookie));
    assert.equal(response.status, 200);
    const { id, polling_url, ownershipToken } = await response.json();
    for (const header of response.headers.getSetCookie()) {
      assert.match(header, /; Secure(?:;|$)/);
    }
    return { response, body: { jobId: id, pollingUrl: polling_url, ownershipToken } };
  }

  async function verify(job: Awaited<ReturnType<typeof start>>, cookie: string) {
    const wrongKey = post(job.body, cookie);
    wrongKey.headers.set("Authorization", "Bearer sk-or-other-visitor");
    assert.equal((await poll(wrongKey)).status, 403);
    const status = await poll(post(job.body, cookie));
    assert.equal(status.status, 200);
    const { playableUrl } = await status.json();
    const response = await play(new Request(origin + playableUrl, {
      headers: { authorization, cookie, range: "bytes=0-31" },
    }));
    assert.equal(response.status, 206);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), clip.subarray(0, 32));
    assert.equal((await play(new Request(origin + playableUrl, { headers: { authorization } }))).status, 403);
  }

  const [a, b] = await Promise.all([start(), start()]);
  for (const order of [[a, b], [b, a]]) {
    const cookie = browserCookies(order.map((job) => job.response));
    await verify(a, cookie);
    await verify(b, cookie);
    assert.equal((await poll(post({ ...a.body, ownershipToken: b.body.ownershipToken }, cookie))).status, 403);
  }
  const cookie = browserCookies([a.response, b.response]);
  const later = await Promise.all([start(cookie), start(cookie), start(cookie)]);
  for (const job of later) {
    assert.equal(job.response.headers.has("set-cookie"), false);
    await verify(job, cookie);
  }
  const stranger = browserCookies([(await start()).response]);
  assert.equal((await poll(post(a.body, stranger))).status, 403);
});
