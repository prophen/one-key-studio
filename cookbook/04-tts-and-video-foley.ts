/**
 * Stage 4 — TTS narration or video-matched Foley
 * POST https://openrouter.ai/api/v1/audio/speech
 *
 *   OPENROUTER_API_KEY=... npx tsx cookbook/04-tts-and-video-foley.ts
 *   VIDEO_URL=https://... OPENROUTER_API_KEY=... npx tsx cookbook/04-tts-and-video-foley.ts
 */

import { mkdir, writeFile } from "node:fs/promises";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  throw new Error("Set OPENROUTER_API_KEY first.");
}

const videoUrl = process.env.VIDEO_URL;
const foley = Boolean(videoUrl);
const model =
  process.env.AUDIO_MODEL ||
  (foley ? "bytedance-seed/seed-audio-1-5" : "hexgrad/kokoro-82m");
const input =
  process.env.NARRATION ||
  (foley
    ? "Soft greenhouse ambience, glass ticks, and distant moth wings."
    : "After midnight, the greenhouse keeps its own library. A firefly librarian shelves the day's seeds.");

const format = process.env.RESPONSE_FORMAT || (model.includes("gemini") ? "wav" : "mp3");
if (!["mp3", "pcm", "wav", "opus", "flac"].includes(format)) {
  throw new Error("Unsupported RESPONSE_FORMAT");
}
const output = `cookbook/out/speech.${format}`;
const body: Record<string, unknown> = {
  model,
  input,
  response_format: format,
  output_delivery: "url",
};

if (foley && videoUrl) {
  body.input_references = [{ type: "video_url", video_url: { url: videoUrl } }];
} else if (process.env.VOICE || model === "hexgrad/kokoro-82m") {
  body.voice = process.env.VOICE || "af_heart";
}

const started = Date.now();
const response = await fetch("https://openrouter.ai/api/v1/audio/speech", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    "X-OpenRouter-Title": "One-Key Studio Cookbook",
  },
  body: JSON.stringify(body),
});

if (!response.ok) {
  throw new Error(`Speech failed (${response.status}): ${await response.text()}`);
}

await mkdir("cookbook/out", { recursive: true });
const contentType = response.headers.get("Content-Type") || "";

if (contentType.includes("application/json")) {
  const payload = (await response.json()) as { url?: string; expires_at?: number };
  if (!payload.url) throw new Error("Speech API returned JSON without a url");
  const audio = await fetch(payload.url);
  if (!audio.ok) throw new Error(`Audio download failed (${audio.status})`);
  await writeFile(output, Buffer.from(await audio.arrayBuffer()));
  console.log("Signed audio URL:", payload.url, "expires_at", payload.expires_at ?? null);
} else {
  await writeFile(output, Buffer.from(await response.arrayBuffer()));
}

console.log(
  JSON.stringify(
    {
      endpoint: "POST /api/v1/audio/speech",
      mode: foley ? "foley" : "tts",
      model,
      provider: response.headers.get("X-Provider-Name"),
      generationId: response.headers.get("X-Generation-Id"),
      latencyMs: Date.now() - started,
      output,
    },
    null,
    2,
  ),
);
