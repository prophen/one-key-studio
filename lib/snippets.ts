import type { AspectRatio, AudioMode, ModelOption } from "@/lib/types";
import { pickFormat } from "@/lib/audio-format";

export type SnippetParams = {
  storyboardModel: string;
  imageModel: string;
  videoModel: string;
  audioModel: string;
  audioOption?: ModelOption;
  generateAudioToggle?: boolean;
  brief: string;
  visualPrompt: string;
  motionPrompt: string;
  narrationScript: string;
  aspectRatio: AspectRatio;
  duration: number;
  resolution: string;
  imageUrl: string;
  videoUrl: string;
  audioMode: AudioMode;
  hasAudioClip: boolean;
};

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function storyboardTypescript(params: SnippetParams): string {
  const prelude = params.hasAudioClip
    ? `import { readFile } from "node:fs/promises";\n\nconst audio = await readFile(process.env.AUDIO_PATH || "voice-note.wav");\n\n`
    : "";
  const content = params.hasAudioClip
    ? `[
      { type: "text", text: "Listen to the voice note and turn it into a storyboard JSON object." },
      { type: "input_audio", input_audio: { data: audio.toString("base64"), format: "wav" } },
    ]`
    : `[{ type: "text", text: ${JSON.stringify(`Turn this brief into a storyboard JSON object:\\n${params.brief || "A cinematic short scene."}`)} }]`;

  return `${prelude}const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.OPENROUTER_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: ${JSON.stringify(params.storyboardModel)},
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "Return JSON with title, visualPrompt, motionPrompt, narrationScript." },
      { role: "user", content: ${content} },
    ],
  }),
});
const data = await response.json();
console.log(data.choices[0].message.content);`;
}

export function storyboardCurl(params: SnippetParams): string {
  const body = {
    model: params.storyboardModel,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "Return JSON with title, visualPrompt, motionPrompt, narrationScript.",
      },
      {
        role: "user",
        content: params.hasAudioClip
          ? [
              {
                type: "text",
                text: "Listen to the voice note and turn it into a storyboard JSON object.",
              },
              {
                type: "input_audio",
                input_audio: { data: "$AUDIO_BASE64", format: "wav" },
              },
            ]
          : `Turn this brief into a storyboard JSON object:\n${params.brief || "A cinematic short scene."}`,
      },
    ],
  };

  if (params.hasAudioClip) {
    const template = {
      ...body,
      messages: [
        body.messages[0],
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Listen to the voice note and turn it into a storyboard JSON object.",
            },
            {
              type: "input_audio",
              input_audio: { data: "", format: "wav" },
            },
          ],
        },
      ],
    };
    return `# Reads the WAV in Node so the recording never lands in argv or the environment.
AUDIO_PATH=\${AUDIO_PATH:-voice-note.wav} node --input-type=module -e '
import { readFileSync } from "node:fs";
const body = ${JSON.stringify(template)};
body.messages[1].content[1].input_audio.data = readFileSync(process.env.AUDIO_PATH || "voice-note.wav").toString("base64");
process.stdout.write(JSON.stringify(body));
' | curl https://openrouter.ai/api/v1/chat/completions \\
  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\
  -H "Content-Type: application/json" \\
  --data-binary @-`;
  }

  return `curl https://openrouter.ai/api/v1/chat/completions \\
  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${json(body).replace(/'/g, `'\\''`)}'`;
}

export function imageTypescript(params: SnippetParams): string {
  return `const response = await fetch("https://openrouter.ai/api/v1/images", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.OPENROUTER_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: ${JSON.stringify(params.imageModel)},
    prompt: ${JSON.stringify(params.visualPrompt || "Cinematic keyframe")},
    aspect_ratio: ${JSON.stringify(params.aspectRatio)},
    response_format: "url",
  }),
});
const data = await response.json();
console.log(data.data[0].url ?? data.data[0].b64_json);`;
}

export function imageCurl(params: SnippetParams): string {
  const body = {
    model: params.imageModel,
    prompt: params.visualPrompt || "Cinematic keyframe",
    aspect_ratio: params.aspectRatio,
    response_format: "url",
  };
  return `curl https://openrouter.ai/api/v1/images \\
  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${json(body).replace(/'/g, `'\\''`)}'`;
}

export function videoTypescript(params: SnippetParams): string {
  return `const submit = await fetch("https://openrouter.ai/api/v1/videos", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.OPENROUTER_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    model: ${JSON.stringify(params.videoModel)},
    prompt: ${JSON.stringify(params.motionPrompt || "Slow cinematic camera move")},
    duration: ${params.duration},${params.generateAudioToggle ? "\n    generate_audio: false," : ""}
    resolution: ${JSON.stringify(params.resolution)},
    aspect_ratio: ${JSON.stringify(params.aspectRatio)},
    frame_images: [
      {
        type: "image_url",
        image_url: { url: ${JSON.stringify(params.imageUrl || "https://example.com/keyframe.png")} },
        frame_type: "first_frame",
      },
    ],
  }),
});
const job = await submit.json();

let status = job;
while (!["completed", "failed", "cancelled", "expired"].includes(status.status)) {
  await new Promise((r) => setTimeout(r, 8000));
  const poll = await fetch(job.polling_url, {
    headers: { Authorization: \`Bearer \${process.env.OPENROUTER_API_KEY}\` },
  });
  status = await poll.json();
  console.log(status.status, status.progress ?? "");
}
console.log(status.urls?.[0] ?? status.unsigned_urls?.[0]);`;
}

export function videoCurl(params: SnippetParams): string {
  const body = {
    model: params.videoModel,
    prompt: params.motionPrompt || "Slow cinematic camera move",
    duration: params.duration,
    generate_audio: params.generateAudioToggle ? false : undefined,
    resolution: params.resolution,
    aspect_ratio: params.aspectRatio,
    frame_images: [
      {
        type: "image_url",
        image_url: { url: params.imageUrl || "https://example.com/keyframe.png" },
        frame_type: "first_frame",
      },
    ],
  };
  return `curl https://openrouter.ai/api/v1/videos \\
  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${json(body).replace(/'/g, `'\\''`)}'

# then poll the returned polling_url:
# curl "$POLLING_URL" -H "Authorization: Bearer $OPENROUTER_API_KEY"`;
}

function speechBody(params: SnippetParams) {
  const foley = params.audioMode === "foley";
  const option = params.audioOption;
  return {
    model: params.audioModel,
    input: (foley && params.motionPrompt) || params.narrationScript || "A short cinematic narration.",
    response_format: pickFormat(option?.responseFormats),
    voice: foley || option?.omitVoice ? undefined : option?.defaultVoice,
    input_references: foley
      ? [{ type: "video_url", video_url: { url: params.videoUrl || "https://example.com/clip.mp4" } }]
      : undefined,
  };
}

export function audioTypescript(params: SnippetParams): string {
  return `const response = await fetch("https://openrouter.ai/api/v1/audio/speech", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.OPENROUTER_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(${json({ ...speechBody(params), output_delivery: "url" })}),
});
if (!response.ok) throw new Error(await response.text());
if (response.headers.get("content-type")?.includes("application/json")) {
  const data = await response.json();
  console.log(data.url);
} else {
  const audio = await response.arrayBuffer();
  console.log("audio bytes", audio.byteLength);
}`;
}

export function audioCurl(params: SnippetParams): string {
  const body = { ...speechBody(params), output_delivery: "stream" };
  return `curl --fail https://openrouter.ai/api/v1/audio/speech \\
  -H "Authorization: Bearer $OPENROUTER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${json(body).replace(/'/g, `'\\''`)}' \\
  --output narration.${body.response_format}`;
}
