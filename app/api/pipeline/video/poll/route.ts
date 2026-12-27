import { getApiKey, shouldUseDemo } from "@/lib/config";
import { demoJobStatus, getDemoJob } from "@/lib/demo-jobs";
import { demoTelemetry, openRouterFetch, readErrorMessage } from "@/lib/openrouter";
import { jsonError } from "@/lib/parse";
import { ownsJob } from "@/lib/session";
import { assertOpenRouterHttpsUrl } from "@/lib/ssrf";

export const dynamic = "force-dynamic";

type Body = {
  demoMode?: boolean;
  pollingUrl?: string;
  jobId?: string;
  model?: string;
  ownershipToken?: string;
};

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return jsonError("Invalid JSON body");
  }

  const model = body.model?.trim() || "google/veo-3.1-lite";
  const demoJob =
    Boolean(body.pollingUrl?.startsWith("demo://")) ||
    Boolean(body.jobId?.startsWith("demo-vid-"));

  if (demoJob) {
    const jobId = body.jobId || body.pollingUrl?.replace("demo://", "") || "";
    const job = getDemoJob(jobId);
    if (!job) return jsonError("Unknown demo job", 404);
    const { status, progress } = demoJobStatus(job);
    const done = status === "completed";
    return Response.json({
      id: job.id,
      status,
      progress,
      statusDetail: done ? null : status === "pending" ? "queued" : "generating",
      playableUrl: done ? "/demo/clip.mp4" : null,
      downloadUrl: done ? "/demo/clip.mp4" : null,
      providerVideoUrl: null,
      expiresAt: null,
      error: null,
      telemetry: demoTelemetry({
        endpoint: "GET /api/v1/videos/{jobId}",
        model: job.model,
        latencyMs: 40,
      }),
    });
  }

  if (shouldUseDemo(body.demoMode)) {
    return jsonError("Live video polling requires a configured API key and Demo Mode off");
  }

  const apiKey = getApiKey(request);
  if (!apiKey) return jsonError("Provide your OpenRouter key for Live Mode.", 401);

  if (!body.pollingUrl) return jsonError("pollingUrl is required");
  if (!body.jobId || !ownsJob(request, body.jobId, body.ownershipToken)) {
    return jsonError("This video job does not belong to the current session", 403);
  }

  let pollingUrl: URL;
  try {
    pollingUrl = assertOpenRouterHttpsUrl(body.pollingUrl, "/api/v1/videos/");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid polling_url");
  }

  const startedAt = Date.now();
  const response = await openRouterFetch(apiKey, pollingUrl.toString(), { method: "GET" });
  if (!response.ok) {
    return jsonError(await readErrorMessage(response, "Video status"), response.status);
  }

  const payload = (await response.json()) as {
    id?: string;
    status?: string;
    progress?: number;
    status_detail?: string;
    urls?: string[];
    unsigned_urls?: string[];
    expires_at?: number;
    error?: string;
    usage?: { cost?: number | null; is_byok?: boolean };
    generation_id?: string;
  };

  const jobId = payload.id ?? body.jobId ?? "";
  if (!jobId || !ownsJob(request, jobId, body.ownershipToken)) {
    return jsonError("This video job does not belong to the current session", 403);
  }

  const signed = payload.urls?.[0] ?? null;
  const unsigned = payload.unsigned_urls?.[0] ?? null;
  const playableUrl = signed
    ? signed
    : unsigned && jobId
      ? `/api/pipeline/video/proxy?jobId=${encodeURIComponent(jobId)}&pollingUrl=${encodeURIComponent(pollingUrl.toString())}&ownershipToken=${encodeURIComponent(body.ownershipToken ?? "")}`
      : null;

  return Response.json({
    id: jobId,
    status: payload.status ?? "pending",
    progress: payload.progress ?? null,
    statusDetail: payload.status_detail ?? null,
    playableUrl,
    downloadUrl: playableUrl,
    providerVideoUrl: signed,
    expiresAt: payload.expires_at ?? null,
    error: payload.error ?? null,
    telemetry: {
      endpoint: "GET /api/v1/videos/{jobId}",
      model,
      provider: response.headers.get("X-Provider-Name"),
      generationId:
        response.headers.get("X-Generation-Id") ?? payload.generation_id ?? payload.id ?? null,
      latencyMs: Date.now() - startedAt,
      usage: payload.usage ?? null,
      demo: false,
    },
  });
}
