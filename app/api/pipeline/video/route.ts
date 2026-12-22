import { ENDPOINTS, shouldUseDemo } from "@/lib/config";
import { createDemoJob } from "@/lib/demo-jobs";
import { simulateLatency } from "@/lib/demo";
import {
  demoTelemetry,
  openRouterFetch,
  readErrorMessage,
  telemetryFromResponse,
} from "@/lib/openrouter";
import { jsonError } from "@/lib/parse";
import { enforceLiveRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Body = {
  demoMode?: boolean;
  model?: string;
  prompt?: string;
  imageUrl?: string;
  duration?: number;
  resolution?: string;
  aspectRatio?: string;
};

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return jsonError("Invalid JSON body");
  }

  const prompt = body.prompt?.trim();
  const imageUrl = body.imageUrl?.trim();
  if (!prompt) return jsonError("prompt is required");
  if (!imageUrl) return jsonError("imageUrl is required");

  const model = body.model?.trim() || "google/veo-3.1-lite";
  const duration = Number(body.duration ?? 4);
  const resolution = body.resolution || "720p";
  const aspectRatio = body.aspectRatio || "16:9";
  const demo = shouldUseDemo(body.demoMode);

  if (demo) {
    const latencyMs = await simulateLatency(280, 520);
    const job = createDemoJob(model);
    return Response.json({
      id: job.id,
      polling_url: `demo://${job.id}`,
      status: "pending",
      telemetry: demoTelemetry({
        endpoint: "POST /api/v1/videos",
        model,
        latencyMs,
      }),
    });
  }

  if (imageUrl.startsWith("data:")) {
    return jsonError(
      "Live image-to-video needs a signed image URL. Generate the keyframe in Live Mode so OpenRouter can return response_format=url.",
    );
  }

  const limited = enforceLiveRateLimit(request);
  if (limited) return limited;

  const startedAt = Date.now();
  const response = await openRouterFetch(ENDPOINTS.videos, {
    method: "POST",
    body: JSON.stringify({
      model,
      prompt,
      duration,
      resolution,
      aspect_ratio: aspectRatio,
      generate_audio: false,
      frame_images: [
        {
          type: "image_url",
          image_url: { url: imageUrl },
          frame_type: "first_frame",
        },
      ],
    }),
  });

  if (!response.ok) {
    return jsonError(await readErrorMessage(response), response.status);
  }

  const payload = (await response.json()) as {
    id?: string;
    polling_url?: string;
    status?: string;
    generation_id?: string;
    usage?: { cost?: number | null; is_byok?: boolean };
  };

  if (!payload.id || !payload.polling_url) {
    return jsonError("Video API did not return a job id and polling_url", 502);
  }

  const telemetry = telemetryFromResponse({
    endpoint: "POST /api/v1/videos",
    model,
    startedAt,
    response,
    usage: payload.usage ?? null,
  });
  if (!telemetry.generationId) {
    telemetry.generationId = payload.generation_id ?? payload.id;
  }

  return Response.json({
    id: payload.id,
    polling_url: payload.polling_url,
    status: payload.status ?? "pending",
    telemetry,
  });
}
