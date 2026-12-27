import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ENDPOINTS, getApiKey, OPENROUTER_HOSTS, shouldUseDemo } from "@/lib/config";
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

const frameLimit = 10 * 1024 * 1024;

function frameData(bytes: Buffer) {
  if (bytes.length > frameLimit) return null;
  // Image responses can omit media_type or label a JPEG as PNG.
  let type: string;
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") type = "jpeg";
  else if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") type = "png";
  else if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") type = "webp";
  else return null;
  return `data:image/${type};base64,${bytes.toString("base64")}`;
}

function isGeneratedMedia(url: URL) {
  return url.origin === "https://storage.googleapis.com" && !url.username && !url.password &&
    /^\/openrouter-generated-media-(us|eu)\/v1\//.test(url.pathname);
}

async function firstFrame(imageUrl: string): Promise<string | null> {
  if (imageUrl === "/sample/seed.jpg") {
    return frameData(await readFile(join(process.cwd(), "public/sample/seed.jpg")));
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(imageUrl)) {
    const encoded = imageUrl.slice(imageUrl.indexOf(",") + 1);
    if (encoded.length > 4 * Math.ceil(frameLimit / 3)) return null;
    return frameData(Buffer.from(encoded, "base64"));
  }
  const url = new URL(imageUrl);
  if (url.protocol !== "https:" || url.username || url.password) return null;

  // Embed OpenRouter's signed output so the video provider need not fetch it.
  // Never fetch arbitrary user URLs or send the visitor's API key to storage.
  const signed = !url.port && OPENROUTER_HOSTS.has(url.hostname) &&
    /^\/api\/v1\/images\/media\/[\w.-]+$/.test(url.pathname);
  if (!signed && !isGeneratedMedia(url)) return imageUrl;
  const options = { cache: "no-store", signal: AbortSignal.timeout(10000) } as const;
  let response = await fetch(url, { ...options, redirect: signed ? "manual" : "error" });
  if (signed && [301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    const target = new URL(response.headers.get("location") ?? "", url);
    if (!isGeneratedMedia(target)) return null;
    response = await fetch(target, { ...options, redirect: "error" });
  }
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!response.ok || !response.body || !type || !/^image\/(jpeg|png|webp)$/.test(type) ||
      Number(response.headers.get("content-length")) > frameLimit) {
    await response.body?.cancel();
    return null;
  }
  // Signed responses may be chunked. Bound the decoded bytes, not just the header.
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > frameLimit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return frameData(Buffer.concat(chunks));
}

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

  const apiKey = getApiKey(request);
  if (!apiKey) return jsonError("Provide your OpenRouter key for Live Mode.", 401);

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

  const frame = await firstFrame(imageUrl).catch(() => null);
  if (!frame) {
    console.warn("video.submit: keyframe unavailable");
    return jsonError("Video: could not read the keyframe. Check the image or generate a fresh keyframe before submitting.");
  }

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
        image_url: { url: frame },
        frame_type: "first_frame",
      },
    ],
  };
  if (catalogModel?.generateAudioToggle) {
    requestBody.generate_audio = false;
  }

  const startedAt = Date.now();
  const response = await openRouterFetch(apiKey, ENDPOINTS.videos, {
    method: "POST",
    body: JSON.stringify(requestBody),
  }).catch(() => null);

  if (!response) {
    console.warn("video.submit: transport failure");
    return jsonError("No video confirmation. Check OpenRouter activity before retrying.", 502);
  }
  if (!response.ok) {
    const message = await readErrorMessage(response, "Video");
    // Only fixed descriptions from readErrorMessage, never provider text or request data.
    console.warn("video.submit: rejected", response.status, message);
    return jsonError(message, response.status);
  }

  const payload = (await response.json().catch(() => null)) as {
    id?: string;
    polling_url?: string;
    status?: string;
    generation_id?: string;
    usage?: { cost?: number | null; is_byok?: boolean };
  };

  if (!payload?.id || !payload.polling_url) {
    console.warn("video.submit: missing job confirmation");
    return jsonError("Video job confirmation was incomplete. Check OpenRouter activity before retrying.", 502);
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
    ownershipToken: createOwnershipToken(payload.id, sessionId, apiKey),
    telemetry,
  });
  if (!existingSession) {
    const secure = requestIsSecure(request);
    result.headers.append("Set-Cookie", sessionCookie(sessionId, secure));
    result.headers.append("Set-Cookie", initialJobCookie(payload.id, sessionId, secure));
  }
  return result;
}
