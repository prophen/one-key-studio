const COOKIE = "oks_session";
const jobs = new Map<string, string>();

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (!rawKey) continue;
    out[rawKey] = decodeURIComponent(rest.join("="));
  }
  return out;
}

export function readSessionId(request: Request): string | null {
  return parseCookies(request.headers.get("cookie"))[COOKIE] ?? null;
}

export function createSessionId(): string {
  return `oks_${crypto.randomUUID()}`;
}

export function sessionCookie(id: string): string {
  return `${COOKIE}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

export function rememberJob(jobId: string, sessionId: string) {
  jobs.set(jobId, sessionId);
}

export function ownsJob(jobId: string, sessionId: string | null): boolean {
  if (!sessionId) return false;
  return jobs.get(jobId) === sessionId;
}
