import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { authorizationUrl, exchangeCode } from "@/lib/oauth";
import { readFile } from "node:fs/promises";
import { ENDPOINTS } from "@/lib/config";
import { POST as image } from "@/app/api/pipeline/image/route";
import { POST as video } from "@/app/api/pipeline/video/route";

function tabStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (name) => values.get(name) ?? null,
    setItem: (name, value) => { values.set(name, value); },
    removeItem: (name) => { values.delete(name); },
  };
}

for (const format of ["storage", "redirect", "base64", "wrong MIME", "unsafe redirect"]) {
  test(`OAuth → fresh ${format} frame → Veo matches the saved sample or stops safely`, async (t) => {
    const storage = tabStorage();
    const origin = "https://studio.example";
    const auth = new URL(await authorizationUrl(origin, storage));
    const token = "sk-or-fixture-exchanged";
    const signed = "https://openrouter.ai/api/v1/images/media/fixture";
    const frame = "https://storage.googleapis.com/openrouter-generated-media-us/v1/seed.jpg?sig=fixture";
    const bytes = await readFile("public/sample/seed.jpg");
    const expected = JSON.parse(await readFile("lib/sea-of-stars.json", "utf8"))[3].body;
    delete expected.provider;
    expected.frame_images[0].image_url.url = "data:image/jpeg;base64," + bytes.toString("base64");
    const calls: string[] = [];
    let matches = false;
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      url = String(url);
      if (url.includes("/models")) return Response.json({ data: [] });
      const bearer = new Headers(init.headers).get("authorization");
      calls.push(url);
      if (url === "https://openrouter.ai/api/v1/auth/keys") return Response.json({ key: token });
      if (url === ENDPOINTS.images) {
        assert.equal(bearer, "Bearer " + token);
        const result = format === "base64" ? { b64_json: bytes.toString("base64") }
          : { url: format.includes("redirect") ? signed : frame };
        return Response.json({ data: [result] });
      }
      if (url === signed || url === frame) {
        assert.equal(bearer, null);
        if (url === signed) {
          assert.equal(init.redirect, "manual");
          return Response.redirect(format === "unsafe redirect" ? "https://other.example/frame" : frame);
        }
        return new Response(new Uint8Array(bytes), {
          headers: { "Content-Type": format === "wrong MIME" ? "image/png" : "image/jpeg" },
        });
      }
      assert.equal(url, ENDPOINTS.videos);
      assert.equal(bearer, "Bearer " + token);
      const actual = JSON.parse(String(init.body));
      matches = actual.frame_images[0].image_url.url === expected.frame_images[0].image_url.url;
      actual.frame_images = expected.frame_images = [];
      assert.deepEqual(actual, expected);
      return Response.json({ id: "fixture", polling_url: url + "/fixture" });
    });
    const key = await exchangeCode(new URLSearchParams({
      code: "fixture", state: auth.searchParams.get("state")!,
    }), storage);
    const request = (body: object) => new Request(origin, {
      method: "POST", headers: { Authorization: "Bearer " + key },
      body: JSON.stringify({ ...body, demoMode: false }),
    });
    const { imageUrl } = await (await image(request({ prompt: "Stars" }))).json();
    const result = await video(request({ prompt: expected.prompt, imageUrl }));
    if (format === "unsafe redirect") {
      assert.equal(result.status, 400);
      assert.deepEqual(calls.slice(2), [signed]);
    } else {
      assert.equal(result.status, 200);
      assert.equal(calls.filter(url => url === ENDPOINTS.videos).length, 1);
      assert.ok(matches);
    }
  });
}

test("OAuth binds one exchange to the initiating tab and keeps the key out of storage", async (t) => {
  const storage = tabStorage();
  const url = new URL(await authorizationUrl("https://studio.example", storage));
  assert.equal(url.origin + url.pathname, "https://openrouter.ai/auth");
  assert.equal(url.searchParams.get("callback_url"), "https://studio.example/");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const params = new URLSearchParams({ code: "fixture", state: url.searchParams.get("state")! });
  const mock = t.mock.method(globalThis, "fetch", async (endpoint: string, init: RequestInit) => {
    assert.equal(endpoint, "https://openrouter.ai/api/v1/auth/keys");
    const body = JSON.parse(String(init.body));
    assert.equal(body.code, "fixture");
    assert.equal(body.code_challenge_method, "S256");
    assert.ok(!url.href.includes(body.code_verifier));
    assert.equal(createHash("sha256").update(body.code_verifier).digest("base64url"), url.searchParams.get("code_challenge"));
    return Response.json({ key: "sk-or-offline-fixture" });
  });
  await assert.rejects(exchangeCode(params, tabStorage()));
  assert.equal(await exchangeCode(params, storage), "sk-or-offline-fixture");
  assert.equal(storage.length, 0);
  await assert.rejects(exchangeCode(params, storage));
  assert.equal(mock.mock.callCount(), 1);
});

test("OAuth rejects insecure origins, wrong state, denial and expired callbacks before exchange", async (t) => {
  const storage = tabStorage();
  const mock = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected exchange"));
  await assert.rejects(authorizationUrl("http://studio.example", storage));
  for (const query of ["error=access_denied", "code=fixture&state=wrong"]) {
    await authorizationUrl("http://localhost:3000", storage);
    await assert.rejects(exchangeCode(new URLSearchParams(query), storage));
    assert.equal(storage.length, 0);
  }
  const url = new URL(await authorizationUrl("https://studio.example", storage));
  const later = Date.now() + 610000;
  t.mock.method(Date, "now", () => later);
  await assert.rejects(exchangeCode(new URLSearchParams({ code: "fixture", state: url.searchParams.get("state")! }), storage));
  assert.equal(mock.mock.callCount(), 0);
});
