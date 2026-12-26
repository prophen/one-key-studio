import { getApiKey, openRouterHeaders } from "@/lib/config";
import { jsonError } from "@/lib/parse";
import { ownsJob } from "@/lib/session";
import { assertOpenRouterHttpsUrl } from "@/lib/ssrf";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const apiKey = getApiKey(request);
  if (!apiKey) {
    return jsonError("Live video proxy requires your OpenRouter key", 401);
  }

  const { searchParams } = new URL(request.url);
  const pollingUrlRaw = searchParams.get("pollingUrl");
  const jobId = searchParams.get("jobId");
  const ownershipToken = searchParams.get("ownershipToken");
  if (!pollingUrlRaw) return jsonError("pollingUrl is required");
  if (!jobId || !ownsJob(request, jobId, ownershipToken)) {
    return jsonError("This video job does not belong to the current session", 403);
  }

  let pollingUrl: URL;
  try {
    pollingUrl = assertOpenRouterHttpsUrl(pollingUrlRaw, "/api/v1/videos/");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid pollingUrl");
  }

  const statusRes = await fetch(pollingUrl, {
    headers: openRouterHeaders(apiKey),
    cache: "no-store",
    redirect: "error",
  });
  if (!statusRes.ok) {
    return jsonError("Unable to load video job", statusRes.status);
  }

  const job = (await statusRes.json()) as {
    unsigned_urls?: string[];
    urls?: string[];
  };

  const signed = job.urls?.[0];
  if (signed) {
    return Response.json({ signedUrl: signed }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const unsigned = job.unsigned_urls?.[0];
  if (!unsigned) {
    return jsonError("No downloadable video URL on this job", 404);
  }

  let contentUrl: URL;
  try {
    contentUrl = assertOpenRouterHttpsUrl(unsigned, "/api/v1/videos/");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid unsigned URL");
  }

  const range = request.headers.get("range");
  const videoRes = await fetch(contentUrl, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(range ? { Range: range } : {}),
    },
    cache: "no-store",
    redirect: "error",
  });

  if (!videoRes.ok || !videoRes.body) {
    return jsonError("Unable to download video content", videoRes.status);
  }

  const headers = new Headers({
    "Content-Type": videoRes.headers.get("Content-Type") || "video/mp4",
    "Cache-Control": "private, no-store",
    "Accept-Ranges": videoRes.headers.get("Accept-Ranges") || "bytes",
  });
  const contentRange = videoRes.headers.get("Content-Range");
  const contentLength = videoRes.headers.get("Content-Length");
  if (contentRange) headers.set("Content-Range", contentRange);
  if (contentLength) headers.set("Content-Length", contentLength);

  return new Response(videoRes.body, {
    status: videoRes.status,
    headers,
  });
}
