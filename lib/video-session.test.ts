import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { POST as submit } from "@/app/api/pipeline/video/route";
import { POST as poll } from "@/app/api/pipeline/video/poll/route";
import { GET as play } from "@/app/api/pipeline/video/proxy/route";
import { ENDPOINTS } from "@/lib/config";
import { sessionCookie } from "@/lib/session";

const origin = "https://studio.example";

function post(body: object, cookie = "") {
  return new Request(origin + "/api/pipeline/video", {
    method: "POST", headers: { cookie }, body: JSON.stringify(body),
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

test("parallel first clips and later clips remain playable in the same browser", async (t) => {
  const clip = await readFile("public/demo/clip.mp4");
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env = { ...env, OPENROUTER_API_KEY: "offline-fixture", OPENROUTER_DEMO_MODE: "false" };
  const jobs = new Map<string, string>();
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/models") || url === ENDPOINTS.chatModels) return Response.json({ data: [] });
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
    const status = await poll(post(job.body, cookie));
    assert.equal(status.status, 200);
    const { playableUrl } = await status.json();
    const response = await play(new Request(origin + playableUrl, {
      headers: { cookie, range: "bytes=0-31" },
    }));
    assert.equal(response.status, 206);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), clip.subarray(0, 32));
    assert.equal((await play(new Request(origin + playableUrl))).status, 403);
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
