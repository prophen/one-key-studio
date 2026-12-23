/**
 * Stage 2 — Keyframe art
 * POST https://openrouter.ai/api/v1/images
 *
 *   OPENROUTER_API_KEY=... npx tsx cookbook/02-generate-keyframe.ts
 */

import { mkdir, writeFile } from "node:fs/promises";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  throw new Error("Set OPENROUTER_API_KEY first.");
}

const model = process.env.IMAGE_MODEL || "bytedance-seed/seedream-5-0-flash";
const prompt =
  process.env.VISUAL_PROMPT ||
  "Cinematic still of a glass greenhouse at midnight, a tiny firefly librarian placing luminous seed-books onto mossy shelves.";
const aspectRatio = process.env.ASPECT_RATIO || "16:9";

const started = Date.now();
const response = await fetch("https://openrouter.ai/api/v1/images", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    "X-OpenRouter-Title": "One-Key Studio Cookbook",
  },
  body: JSON.stringify({
    model,
    prompt,
    aspect_ratio: aspectRatio,
    response_format: "url",
  }),
});

if (!response.ok) {
  throw new Error(`Image generation failed (${response.status}): ${await response.text()}`);
}

const payload = (await response.json()) as {
  data?: Array<{ url?: string; b64_json?: string; media_type?: string }>;
  expires_at?: number;
  usage?: unknown;
};

const image = payload.data?.[0];
if (!image) {
  throw new Error("Image API returned no data");
}

await mkdir("cookbook/out", { recursive: true });

if (image.url) {
  console.log("Signed image URL:", image.url);
} else if (image.b64_json) {
  const bytes = Buffer.from(image.b64_json, "base64");
  await writeFile("cookbook/out/keyframe.png", bytes);
  console.log("Wrote cookbook/out/keyframe.png from b64_json");
} else {
  throw new Error("Image API returned neither url nor b64_json");
}

console.log(
  JSON.stringify(
    {
      endpoint: "POST /api/v1/images",
      model,
      provider: response.headers.get("X-Provider-Name"),
      generationId: response.headers.get("X-Generation-Id"),
      latencyMs: Date.now() - started,
      expiresAt: payload.expires_at ?? null,
      usage: payload.usage ?? null,
    },
    null,
    2,
  ),
);
