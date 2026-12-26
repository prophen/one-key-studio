import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getApiKey } from "@/lib/config";

const SESSION_COOKIE = "oks_session";

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    if (trimmed.slice(0, eq) !== name) continue;
    const raw = trimmed.slice(eq + 1);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

export function readSessionId(request: Request): string | null {
  const value = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  return value && /^oks_[A-Za-z0-9-]+$/.test(value) ? value : null;
}

export function createSessionId(): string {
  return `oks_${crypto.randomUUID()}`;
}

export function requestIsSecure(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function cookieSuffix(secure: boolean): string {
  return `HttpOnly; SameSite=Lax; Max-Age=86400${secure ? "; Secure" : ""}`;
}

export function sessionCookie(id: string, secure = false): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(id)}; Path=/; ${cookieSuffix(secure)}`;
}

function initialCookieName(jobId: string): string {
  return "oks_initial_" + createHash("sha256").update(jobId).digest("base64url");
}

// Concurrent first submissions can overwrite the shared cookie before either poll.
export function initialJobCookie(jobId: string, sessionId: string, secure = false): string {
  return `${initialCookieName(jobId)}=${encodeURIComponent(sessionId)}; Path=/api/pipeline/video; ${cookieSuffix(secure)}`;
}

export function createOwnershipToken(jobId: string, sessionId: string, apiKey: string): string {
  return createHmac("sha256", apiKey)
    .update(`${jobId}:${sessionId}`)
    .digest("hex");
}

export function ownsJob(
  request: Request,
  jobId: string,
  token: string | null | undefined,
): boolean {
  const sessionId = readSessionId(request);
  if (!sessionId || typeof token !== "string" || typeof jobId !== "string") return false;
  const apiKey = getApiKey(request);
  if (!apiKey) return false;
  const left = Buffer.from(token);
  const matches = (id: string) => {
    const right = Buffer.from(createOwnershipToken(jobId, id, apiKey));
    return left.length === right.length && timingSafeEqual(left, right);
  };
  if (matches(sessionId)) return true;
  const initial = readCookie(request.headers.get("cookie"), initialCookieName(jobId));
  return !!initial && /^oks_[A-Za-z0-9-]+$/.test(initial) && matches(initial);
}
