import { getApiKey, openRouterHeaders } from "@/lib/config";
import { jsonError } from "@/lib/parse";
import { assertOpenRouterHttpsUrl } from "@/lib/ssrf";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return jsonError("Live video proxy requires OPENROUTER_API_KEY", 401);
  }

  const { searchParams } = new URL(request.url);
  const pollingUrlRaw = searchParams.get("pollingUrl");
  if (!pollingUrlRaw) return jsonError("pollingUrl is required");

  let pollingUrl: URL;
  try {
    pollingUrl = assertOpenRouterHttpsUrl(pollingUrlRaw, "/api/v1/videos/");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid pollingUrl");
  }

  const statusRes = await fetch(pollingUrl, {
    headers: openRouterHeaders(apiKey),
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
    return Response.redirect(signed, 302);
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

  const videoRes = await fetch(contentUrl, {
    headers: { Authorization: `Bearer ${apiKey}` },
    redirect: "error",
  });

  if (!videoRes.ok || !videoRes.body) {
    return jsonError("Unable to download video content", videoRes.status);
  }

  return new Response(videoRes.body, {
    status: 200,
    headers: {
      "Content-Type": videoRes.headers.get("Content-Type") || "video/mp4",
      "Cache-Control": "private, max-age=60",
    },
  });
}
