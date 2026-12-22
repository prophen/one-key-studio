import { ENDPOINTS, shouldUseDemo, siteUrl } from "@/lib/config";
import { DEFAULT_VOICES } from "@/lib/curated-models";
import { demoNarrationUrl, simulateLatency } from "@/lib/demo";
import {
  demoTelemetry,
  openRouterFetch,
  readErrorMessage,
  telemetryFromResponse,
} from "@/lib/openrouter";
import { jsonError } from "@/lib/parse";
import { enforceLiveRateLimit } from "@/lib/rate-limit";
import type { AudioMode } from "@/lib/types";

export const dynamic = "force-dynamic";

type Body = {
  demoMode?: boolean;
  model?: string;
  mode?: AudioMode;
  input?: string;
  videoUrl?: string;
  voice?: string;
};

function absolutize(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) {
    return url;
  }
  return `${siteUrl().replace(/\/$/, "")}${url.startsWith("/") ? url : `/${url}`}`;
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return jsonError("Invalid JSON body");
  }

  const mode: AudioMode = body.mode === "foley" ? "foley" : "tts";
  const input = body.input?.trim();
  if (!input) return jsonError("input is required");

  const model =
    body.model?.trim() ||
    (mode === "foley" ? "bytedance-seed/seed-audio-1-5" : "hexgrad/kokoro-82m");
  const demo = shouldUseDemo(body.demoMode);

  if (demo) {
    const latencyMs = await simulateLatency(480, 980);
    return Response.json({
      audioUrl: demoNarrationUrl(mode),
      mediaType: "audio/wav",
      expiresAt: null,
      telemetry: demoTelemetry({
        endpoint: "POST /api/v1/audio/speech",
        model,
        latencyMs,
      }),
    });
  }

  if (mode === "foley") {
    if (!body.videoUrl) return jsonError("videoUrl is required for Foley");
    const absolute = absolutize(body.videoUrl);
    if (!absolute.startsWith("https://") && !absolute.startsWith("http://")) {
      return jsonError("Foley needs a public http(s) video URL");
    }
  }

  const limited = enforceLiveRateLimit(request);
  if (limited) return limited;

  const payload: Record<string, unknown> = {
    model,
    input,
    response_format: "mp3",
    output_delivery: "url",
  };

  if (mode === "foley" && body.videoUrl) {
    payload.input_references = [
      {
        type: "video_url",
        video_url: { url: absolutize(body.videoUrl) },
      },
    ];
  } else {
    const voice = body.voice || DEFAULT_VOICES[model];
    if (voice) payload.voice = voice;
  }

  const startedAt = Date.now();
  const response = await openRouterFetch(ENDPOINTS.speech, {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    return jsonError(await readErrorMessage(response), response.status);
  }

  const contentType = response.headers.get("Content-Type") || "";
  const telemetry = telemetryFromResponse({
    endpoint: "POST /api/v1/audio/speech",
    model,
    startedAt,
    response,
  });

  if (contentType.includes("application/json")) {
    const json = (await response.json()) as {
      url?: string;
      media_type?: string;
      expires_at?: number;
      usage?: { cost?: number };
    };
    if (!json.url) return jsonError("Speech API returned JSON without a url", 502);
    telemetry.usage = json.usage ?? telemetry.usage;
    return Response.json({
      audioUrl: json.url,
      mediaType: json.media_type || "audio/mpeg",
      expiresAt: json.expires_at ?? null,
      telemetry,
    });
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const mediaType = contentType.split(";")[0] || "audio/mpeg";
  return Response.json({
    audioUrl: `data:${mediaType};base64,${buffer.toString("base64")}`,
    mediaType,
    expiresAt: null,
    telemetry,
  });
}
