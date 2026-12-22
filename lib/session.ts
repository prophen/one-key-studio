import { createHmac, timingSafeEqual } from "node:crypto";
import { getApiKey } from "@/lib/config";

const SESSION_COOKIE = "oks_session";
const JOBS_COOKIE = "oks_jobs";

function signingKey(): string {
  return getApiKey() || "one-key-studio-session";
}

function signJob(jobId: string, sessionId: string): string {
  return createHmac("sha256", signingKey())
    .update(`${jobId}:${sessionId}`)
    .digest("hex");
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

function readJobTokens(header: string | null): Record<string, string> {
  const raw = readCookie(header, JOBS_COOKIE);
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const entry of raw.split("|")) {
    const split = entry.lastIndexOf(":");
    if (split <= 0) continue;
    out[entry.slice(0, split)] = entry.slice(split + 1);
  }
  return out;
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

export function jobOwnershipCookie(
  request: Request,
  jobId: string,
  sessionId: string,
): string {
  const tokens = readJobTokens(request.headers.get("cookie"));
  tokens[jobId] = signJob(jobId, sessionId);
  const encoded = Object.entries(tokens)
    .map(([id, token]) => `${id}:${token}`)
    .join("|");
  return `${JOBS_COOKIE}=${encodeURIComponent(encoded)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

export function ownsJob(request: Request, jobId: string): boolean {
  const sessionId = readSessionId(request);
  if (!sessionId) return false;
  const token = readJobTokens(request.headers.get("cookie"))[jobId];
  if (!token) return false;
  const expected = signJob(jobId, sessionId);
  const left = Buffer.from(token);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
