import { createHash } from "node:crypto";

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

// Bound parsing work separately from the quota for verified live jobs.
const exportAttempts = new Map<string, Bucket>();
export function limitExportAttempts(visitorKey: string): Response | null {
  const visitor = createHash("sha256").update(visitorKey).digest("hex");
  const now = Date.now();
  const bucket = exportAttempts.get(visitor);
  if (bucket && bucket.resetAt > now) {
    if (bucket.count >= 20) {
      return Response.json({ error: "Too many export attempts. Try again shortly." }, {
        status: 429,
        headers: { "Retry-After": String(Math.ceil((bucket.resetAt - now) / 1000)) },
      });
    }
    bucket.count++;
    return null;
  }

  exportAttempts.delete(visitor);
  if (exportAttempts.size >= 4096) {
    const oldest = exportAttempts.keys().next().value;
    if (oldest) exportAttempts.delete(oldest);
  }
  exportAttempts.set(visitor, { count: 1, resetAt: now + 60000 });
  return null;
}

// Keys are visitor supplied. Cap simultaneous buffers even if keys rotate.
let activeParsers = 0;
export async function parseExport<T>(visitorKey: string, parse: () => Promise<T>): Promise<T | Response> {
  const throttled = limitExportAttempts(visitorKey);
  if (throttled) return throttled;
  if (activeParsers >= 8) {
    return Response.json({ error: "Exports are busy. Try again shortly." }, {
      status: 503,
      headers: { "Retry-After": "2" },
    });
  }
  activeParsers++;
  try {
    return await parse();
  } finally {
    activeParsers--;
  }
}
