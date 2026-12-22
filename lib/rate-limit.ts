type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();

const WINDOW_MS = 10 * 60 * 1000;
const MAX_LIVE_REQUESTS = 30;
const MAX_GLOBAL_LIVE_REQUESTS = 200;

let globalBucket: Bucket = { count: 0, resetAt: 0 };

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function enforceLiveRateLimit(request: Request): Response | null {
  const now = Date.now();
  if (globalBucket.resetAt <= now) {
    globalBucket = { count: 0, resetAt: now + WINDOW_MS };
  }
  if (globalBucket.count >= MAX_GLOBAL_LIVE_REQUESTS) {
    const retryAfter = Math.max(1, Math.ceil((globalBucket.resetAt - now) / 1000));
    return Response.json(
      {
        error: "Studio-wide live generation limit reached. Switch on Demo Mode or try again later.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfter) },
      },
    );
  }

  const ip = clientIp(request);
  const current = buckets.get(ip);

  if (!current || current.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    globalBucket.count += 1;
    return null;
  }

  if (current.count >= MAX_LIVE_REQUESTS) {
    const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return Response.json(
      {
        error: "Rate limit exceeded for live generation. Switch on Demo Mode or try again later.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfter) },
      },
    );
  }

  current.count += 1;
  globalBucket.count += 1;
  return null;
}
