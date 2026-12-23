import { ENDPOINTS, shouldUseDemo } from "@/lib/config";
import { createDemoJob } from "@/lib/demo-jobs";
import { simulateLatency } from "@/lib/demo";
import { findModel } from "@/lib/models";
import {
  demoTelemetry,
  openRouterFetch,
  readErrorMessage,
  telemetryFromResponse,
} from "@/lib/openrouter";
import { jsonError } from "@/lib/parse";
import { enforceLiveRateLimit } from "@/lib/rate-limit";
import {
  createOwnershipToken,
  createSessionId,
  initialJobCookie,
  readSessionId,
  requestIsSecure,
  sessionCookie,
} from "@/lib/session";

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
      ownershipToken: "demo",
      telemetry: demoTelemetry({
        endpoint: "POST /api/v1/videos",
        model,
        latencyMs,
      }),
    });
  }

  if (imageUrl.startsWith("data:image/svg")) {
    return jsonError("Live image-to-video cannot use a Demo Mode SVG keyframe.");
  }
  if (
    imageUrl.startsWith("data:") &&
    !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(imageUrl)
  ) {
    return jsonError("Live image-to-video needs a signed image URL or a PNG/JPEG/WebP data URL.");
  }

  const catalogModel = await findModel("video", model);
  if (catalogModel?.durations?.length && !catalogModel.durations.includes(duration)) {
    return jsonError(
      `Duration ${duration}s is not supported by ${model}. Supported: ${catalogModel.durations.join(", ")}`,
    );
  }
  if (catalogModel?.resolutions?.length && !catalogModel.resolutions.includes(resolution)) {
    return jsonError(
      `Resolution ${resolution} is not supported by ${model}. Supported: ${catalogModel.resolutions.join(", ")}`,
    );
  }
  if (catalogModel?.aspectRatios?.length && !catalogModel.aspectRatios.includes(aspectRatio)) {
    return jsonError(
      `Aspect ratio ${aspectRatio} is not supported by ${model}. Supported: ${catalogModel.aspectRatios.join(", ")}`,
    );
  }

  const limited = enforceLiveRateLimit(request);
  if (limited) return limited;

  const existingSession = readSessionId(request);
  const sessionId = existingSession ?? createSessionId();

  const requestBody: Record<string, unknown> = {
    model,
    prompt,
    duration,
    resolution,
    aspect_ratio: aspectRatio,
    frame_images: [
      {
        type: "image_url",
        image_url: { url: imageUrl },
        frame_type: "first_frame",
      },
    ],
  };
  if (catalogModel?.generateAudioToggle) {
    requestBody.generate_audio = false;
  }

  const startedAt = Date.now();
  const response = await openRouterFetch(ENDPOINTS.videos, {
    method: "POST",
    body: JSON.stringify(requestBody),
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

  const result = Response.json({
    id: payload.id,
    polling_url: payload.polling_url,
    status: payload.status ?? "pending",
    ownershipToken: createOwnershipToken(payload.id, sessionId),
    telemetry,
  });
  if (!existingSession) {
    const secure = requestIsSecure(request);
    result.headers.append("Set-Cookie", sessionCookie(sessionId, secure));
    result.headers.append("Set-Cookie", initialJobCookie(payload.id, sessionId, secure));
  }
  return result;
}
