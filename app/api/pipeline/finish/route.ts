import { assemble } from "@/lib/assemble";
import { ENDPOINTS, getApiKey, OPENROUTER_HOSTS } from "@/lib/config";
import type { Sources } from "@/lib/film";
import { jsonError } from "@/lib/parse";
import { enforceLiveRateLimit, parseExport } from "@/lib/rate-limit";
import { ownsJob } from "@/lib/session";
import { assertOpenRouterHttpsUrl } from "@/lib/ssrf";

export const runtime = "nodejs";
export const maxDuration = 60;

const maxVoice = 1024 * 1024;
const maxClip = 32 * maxVoice;

async function bounded(response: Response, limit: number, signal?: AbortSignal) {
  if (!response.ok || !response.body) throw new Error("Media unavailable");
  const reader = response.body.getReader();
  signal?.addEventListener("abort", () => void reader.cancel().catch(() => {}), { once: true });
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    signal?.throwIfAborted();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      throw new Error("Media too large");
    }
    chunks.push(value);
  }
}

async function media(raw: string, limit: number, key?: string) {
  let url = new URL(raw);
  for (let i = 0; i < 3; i++) {
    if (url.protocol !== "https:" || url.port || url.username || url.password) break;
    const router = OPENROUTER_HOSTS.has(url.hostname) && /^\/api\/v1\/(videos|audio)\//.test(url.pathname);
    const storage = url.hostname === "storage.googleapis.com" && /^\/openrouter-generated-media-(us|eu)\/v1\//.test(url.pathname);
    if (!router && !storage) break;
    const response = await fetch(url, {
      headers: router && key && i === 0 ? { Authorization: "Bearer " + key } : {},
      redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(20000),
    });
    if (response.status < 300 || response.status >= 400) return bounded(response, limit);
    await response.body?.cancel();
    url = new URL(response.headers.get("location") || "", url);
  }
  throw new Error("Unexpected media URL");
}

export async function POST(request: Request) {
  const key = getApiKey(request);
  if (!key) return jsonError("Connect OpenRouter first.", 401);
  try {
    // Confirm the clip before allocating a narration buffer, even for a new bearer key.
    const job = {
      id: request.headers.get("X-Clip-Id") ?? "",
      ownershipToken: request.headers.get("X-Clip-Token"),
      polling_url: request.headers.get("X-Clip-Poll") ?? "",
    };
    if (!ownsJob(request, job.id, job.ownershipToken)) return jsonError("Unknown clip.", 403);
    const poll = assertOpenRouterHttpsUrl(job.polling_url, "/api/v1/videos/");
    if (!/^[a-zA-Z0-9_-]+$/.test(job.id) || poll.pathname !== new URL(ENDPOINTS.videos).pathname + "/" + job.id) return jsonError("Invalid job.");
    const response = await fetch(poll, {
      headers: { Authorization: "Bearer " + key }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return jsonError("Could not retrieve your clip.", 502);
    const result = await response.json();
    if (result.id !== job.id || result.status !== "completed") return jsonError("Clip is not ready.");
    const sources = await parseExport(key, async () => {
      const input = new Response(request.body);
      const body = await bounded(input, 2 * maxVoice, AbortSignal.timeout(10000));
      return JSON.parse(body.toString()) as Pick<Sources, "narration">;
    });
    if (sources instanceof Response) return sources;
    const { narration } = sources;
    // Charge the shared export budget only after the provider confirms the job.
    const limited = enforceLiveRateLimit(request);
    if (limited) return limited;
    const unsigned = result.unsigned_urls?.[0];
    if (unsigned) assertOpenRouterHttpsUrl(unsigned, "/api/v1/videos/");
    const video = await media(unsigned || result.urls?.[0], maxClip, unsigned ? key : undefined);
    const voice = narration.startsWith("data:")
      ? Buffer.from(narration.slice(narration.indexOf(",") + 1), "base64")
      : await media(narration, maxVoice);
    if (voice.length > maxVoice) return jsonError("Narration too large.");
    const film = await assemble(video, voice);
    return new Response(new Uint8Array(film), { headers: {
      "Content-Type": "video/mp4", "Cache-Control": "private, no-store",
    } });
  } catch {
    return jsonError("Could not combine these tracks. No new generation was requested.", 502);
  }
}
