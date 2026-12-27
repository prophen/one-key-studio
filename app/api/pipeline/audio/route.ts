import { pickFormat } from "@/lib/audio-format";
import { ENDPOINTS, getApiKey, shouldUseDemo } from "@/lib/config";
import { DEFAULT_VOICES } from "@/lib/curated-models";
import { demoNarrationUrl, simulateLatency } from "@/lib/demo";
import { findModel } from "@/lib/models";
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
  inline?: boolean;
};

function isPublicHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
  } catch {
    return false;
  }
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
    if (!isPublicHttpUrl(body.videoUrl)) {
      return jsonError(
        "Foley needs a public HTTPS video URL that the provider can download. Signed OpenRouter clip URLs work; localhost proxy URLs do not.",
      );
    }
  }

  const apiKey = getApiKey(request);
  if (!apiKey) return jsonError("Provide your OpenRouter key for Live Mode.", 401);

  const limited = enforceLiveRateLimit(request);
  if (limited) return limited;

  const catalogModel = await findModel(mode === "foley" ? "foley" : "audio", model);
  const payload: Record<string, unknown> = {
    model,
    input,
    response_format: pickFormat(catalogModel?.responseFormats),
    output_delivery: body.inline ? undefined : "url",
  };

  if (mode === "foley" && body.videoUrl) {
    payload.input_references = [
      {
        type: "video_url",
        video_url: { url: body.videoUrl },
      },
    ];
  } else if (!catalogModel?.omitVoice) {
    const voice = body.voice || catalogModel?.defaultVoice || DEFAULT_VOICES[model];
    if (voice) payload.voice = voice;
  }

  const startedAt = Date.now();
  const response = await openRouterFetch(apiKey, ENDPOINTS.speech, {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    return jsonError(await readErrorMessage(response, mode === "foley" ? "Foley" : "Narration"), response.status);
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
