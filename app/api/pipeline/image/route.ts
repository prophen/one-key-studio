import { ENDPOINTS, getApiKey, shouldUseDemo } from "@/lib/config";
import { demoKeyframeSvg, simulateLatency } from "@/lib/demo";
import {
  demoTelemetry,
  openRouterFetch,
  readErrorMessage,
  telemetryFromResponse,
} from "@/lib/openrouter";
import { jsonError } from "@/lib/parse";
import { enforceLiveRateLimit } from "@/lib/rate-limit";
import type { AspectRatio } from "@/lib/types";

export const dynamic = "force-dynamic";

type Body = {
  demoMode?: boolean;
  model?: string;
  prompt?: string;
  aspectRatio?: AspectRatio;
};

const ASPECTS = new Set(["16:9", "9:16", "1:1"]);

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return jsonError("Invalid JSON body");
  }

  const prompt = body.prompt?.trim();
  if (!prompt) return jsonError("prompt is required");

  const model = body.model?.trim() || "bytedance-seed/seedream-5-0-flash";
  const aspectRatio = ASPECTS.has(body.aspectRatio ?? "")
    ? (body.aspectRatio as AspectRatio)
    : "16:9";
  const demo = shouldUseDemo(body.demoMode);

  if (demo) {
    const latencyMs = await simulateLatency(500, 1100);
    return Response.json({
      imageUrl: demoKeyframeSvg(prompt, aspectRatio),
      mediaType: "image/svg+xml",
      expiresAt: null,
      telemetry: demoTelemetry({
        endpoint: "POST /api/v1/images",
        model,
        latencyMs,
      }),
    });
  }

  const apiKey = getApiKey(request);
  if (!apiKey) return jsonError("Provide your OpenRouter key for Live Mode.", 401);

  const limited = enforceLiveRateLimit(request);
  if (limited) return limited;

  const startedAt = Date.now();
  const response = await openRouterFetch(apiKey, ENDPOINTS.images, {
    method: "POST",
    body: JSON.stringify({
      model,
      prompt,
      aspect_ratio: aspectRatio,
      response_format: "url",
    }),
  });

  if (!response.ok) {
    return jsonError(await readErrorMessage(response, "Keyframe"), response.status);
  }

  const payload = (await response.json()) as {
    data?: Array<{ url?: string; b64_json?: string; media_type?: string }>;
    expires_at?: number;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
      cost?: number;
    };
  };

  const image = payload.data?.[0];
  if (!image) {
    return jsonError("Image API returned no data", 502);
  }

  let imageUrl = image.url ?? "";
  const mediaType = image.media_type || "image/png";
  if (!imageUrl && image.b64_json) {
    imageUrl = `data:${mediaType};base64,${image.b64_json}`;
  }
  if (!imageUrl) {
    return jsonError("Image API returned neither url nor b64_json", 502);
  }

  return Response.json({
    imageUrl,
    mediaType,
    expiresAt: payload.expires_at ?? null,
    telemetry: telemetryFromResponse({
      endpoint: "POST /api/v1/images",
      model,
      startedAt,
      response,
      usage: payload.usage ?? null,
    }),
  });
}
