import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getApiKey } from "@/lib/config";

const SESSION_COOKIE = "oks_session";

function signingKey(): string {
  return getApiKey() || "one-key-studio-session";
}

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

export function sessionCookie(id: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

function initialCookieName(jobId: string): string {
  return "oks_initial_" + createHash("sha256").update(jobId).digest("base64url");
}

// Concurrent first submissions can overwrite the shared cookie before either poll.
export function initialJobCookie(jobId: string, sessionId: string): string {
  return `${initialCookieName(jobId)}=${encodeURIComponent(sessionId)}; Path=/api/pipeline/video; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

export function createOwnershipToken(jobId: string, sessionId: string): string {
  return createHmac("sha256", signingKey())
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
  const left = Buffer.from(token);
  function matches(id: string) {
    const right = Buffer.from(createOwnershipToken(jobId, id));
    return left.length === right.length && timingSafeEqual(left, right);
  }
  if (matches(sessionId)) return true;
  const initial = readCookie(request.headers.get("cookie"), initialCookieName(jobId));
  return !!initial && /^oks_[A-Za-z0-9-]+$/.test(initial) && matches(initial);
}
