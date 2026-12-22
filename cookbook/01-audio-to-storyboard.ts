/**
 * Stage 1 — Voice note or text brief → storyboard
 * POST https://openrouter.ai/api/v1/chat/completions
 *
 *   OPENROUTER_API_KEY=... npx tsx cookbook/01-audio-to-storyboard.ts
 *   AUDIO_PATH=./voice-note.wav OPENROUTER_API_KEY=... npx tsx cookbook/01-audio-to-storyboard.ts
 */

import { readFile } from "node:fs/promises";

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  throw new Error("Set OPENROUTER_API_KEY first.");
}

const model = process.env.STORYBOARD_MODEL || "~google/gemini-flash-latest";
const brief =
  process.env.BRIEF ||
  "A midnight greenhouse where a firefly librarian shelves glowing seed-books.";

const userContent: Array<Record<string, unknown>> = [
  {
    type: "text",
    text: process.env.AUDIO_PATH
      ? "Listen to the voice note and return JSON with title, visualPrompt, motionPrompt, narrationScript."
      : `Turn this brief into JSON with title, visualPrompt, motionPrompt, narrationScript:\n${brief}`,
  },
];

if (process.env.AUDIO_PATH) {
  const audio = await readFile(process.env.AUDIO_PATH);
  const format = process.env.AUDIO_PATH.endsWith(".mp3") ? "mp3" : "wav";
  userContent.push({
    type: "input_audio",
    input_audio: {
      data: audio.toString("base64"),
      format,
    },
  });
}

const started = Date.now();
const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    "X-OpenRouter-Title": "One-Key Studio Cookbook",
  },
  body: JSON.stringify({
    model,
    temperature: 0.7,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "You write short cinematic storyboards. Return only JSON with title, visualPrompt, motionPrompt, narrationScript.",
      },
      { role: "user", content: userContent },
    ],
  }),
});

if (!response.ok) {
  throw new Error(`Storyboard failed (${response.status}): ${await response.text()}`);
}

const payload = (await response.json()) as {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: unknown;
};

console.log(
  JSON.stringify(
    {
      endpoint: "POST /api/v1/chat/completions",
      model,
      provider: response.headers.get("X-Provider-Name"),
      generationId: response.headers.get("X-Generation-Id"),
      latencyMs: Date.now() - started,
      usage: payload.usage ?? null,
      storyboard: JSON.parse(payload.choices?.[0]?.message?.content || "{}"),
    },
    null,
    2,
  ),
);
