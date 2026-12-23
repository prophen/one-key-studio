/**
 * Stage 3 — Image-to-video
 * POST https://openrouter.ai/api/v1/videos then poll polling_url
 *
 *   FIRST_FRAME_URL=https://... OPENROUTER_API_KEY=... npx tsx cookbook/03-image-to-video.ts
 */

import { mkdir, writeFile } from "node:fs/promises";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  throw new Error("Set OPENROUTER_API_KEY first.");
}

const firstFrameUrl = process.env.FIRST_FRAME_URL;
if (!firstFrameUrl) {
  throw new Error("Set FIRST_FRAME_URL to a directly downloadable image URL.");
}

const model = process.env.VIDEO_MODEL || "google/veo-3.1-lite";
const prompt =
  process.env.MOTION_PROMPT ||
  "Slow dolly through the greenhouse as fireflies drift between shelves.";

const headers = {
  Authorization: `Bearer ${apiKey}`,
  "Content-Type": "application/json",
  "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  "X-OpenRouter-Title": "One-Key Studio Cookbook",
};

function assertOpenRouterVideoUrl(raw: string): string {
  const parsed = new URL(raw);
  const allowed = new Set(["openrouter.ai", "eu.openrouter.ai", "us.openrouter.ai"]);
  if (parsed.protocol !== "https:" || !allowed.has(parsed.hostname)) {
    throw new Error("polling_url must be https on an OpenRouter host");
  }
  if (!parsed.pathname.startsWith("/api/v1/videos/")) {
    throw new Error("polling_url path is not an OpenRouter video path");
  }
  return parsed.toString();
}

const started = Date.now();
const submit = await fetch("https://openrouter.ai/api/v1/videos", {
  method: "POST",
  headers,
  redirect: "error",
  body: JSON.stringify({
    model,
    prompt,
    duration: Number(process.env.DURATION || 4),
    resolution: process.env.RESOLUTION || "720p",
    aspect_ratio: process.env.ASPECT_RATIO || "16:9",
    generate_audio: false,
    frame_images: [
      {
        type: "image_url",
        image_url: { url: firstFrameUrl },
        frame_type: "first_frame",
      },
    ],
  }),
});

if (!submit.ok) {
  throw new Error(`Video submit failed (${submit.status}): ${await submit.text()}`);
}

const job = (await submit.json()) as {
  id: string;
  polling_url: string;
  status: string;
};

console.log("Job submitted", {
  id: job.id,
  status: job.status,
  polling_url: job.polling_url,
  provider: submit.headers.get("X-Provider-Name"),
  generationId: submit.headers.get("X-Generation-Id"),
});

const pollingUrl = assertOpenRouterVideoUrl(job.polling_url);
const deadline = Date.now() + 10 * 60_000;
let completed: {
  status: string;
  urls?: string[];
  unsigned_urls?: string[];
  usage?: unknown;
  error?: string;
} | null = null;

while (!completed) {
  if (Date.now() > deadline) {
    throw new Error(`Timed out waiting for video job ${job.id}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  const poll = await fetch(pollingUrl, {
    headers: { Authorization: `Bearer ${apiKey}` },
    redirect: "error",
  });
  if (!poll.ok) {
    throw new Error(`Polling failed (${poll.status}): ${await poll.text()}`);
  }
  const status = (await poll.json()) as {
    status: string;
    progress?: number;
    urls?: string[];
    unsigned_urls?: string[];
    usage?: unknown;
    error?: string;
  };
  console.log("Status:", status.status, status.progress ?? "");
  if (status.status === "completed") {
    completed = status;
  } else if (["failed", "cancelled", "expired"].includes(status.status)) {
    throw new Error(`Job ended with ${status.status}: ${status.error ?? "unknown error"}`);
  }
}

await mkdir("cookbook/out", { recursive: true });

if (completed.urls?.[0]) {
  const video = await fetch(completed.urls[0]);
  if (!video.ok) throw new Error(`Video download failed (${video.status})`);
  await writeFile("cookbook/out/clip.mp4", Buffer.from(await video.arrayBuffer()));
} else if (completed.unsigned_urls?.[0]) {
  const contentUrl = assertOpenRouterVideoUrl(completed.unsigned_urls[0]);
  const video = await fetch(contentUrl, {
    headers: { Authorization: `Bearer ${apiKey}` },
    redirect: "error",
  });
  if (!video.ok) throw new Error(`Video download failed (${video.status})`);
  await writeFile("cookbook/out/clip.mp4", Buffer.from(await video.arrayBuffer()));
} else {
  throw new Error("Completed job had no urls or unsigned_urls");
}

console.log(
  JSON.stringify(
    {
      endpoint: "POST /api/v1/videos",
      model,
      latencyMs: Date.now() - started,
      output: "cookbook/out/clip.mp4",
      usage: completed.usage ?? null,
    },
    null,
    2,
  ),
);
