export const OPENROUTER_ORIGIN = "https://openrouter.ai";

export const OPENROUTER_HOSTS = new Set([
  "openrouter.ai",
  "eu.openrouter.ai",
  "us.openrouter.ai",
]);

export const ENDPOINTS = {
  chat: `${OPENROUTER_ORIGIN}/api/v1/chat/completions`,
  images: `${OPENROUTER_ORIGIN}/api/v1/images`,
  videos: `${OPENROUTER_ORIGIN}/api/v1/videos`,
  speech: `${OPENROUTER_ORIGIN}/api/v1/audio/speech`,
  imageModels: `${OPENROUTER_ORIGIN}/api/v1/images/models`,
  videoModels: `${OPENROUTER_ORIGIN}/api/v1/videos/models`,
  speechModels: `${OPENROUTER_ORIGIN}/api/v1/audio/speech/models`,
  chatModels: `${OPENROUTER_ORIGIN}/api/v1/models?input_modalities=audio&output_modalities=text&limit=20`,
} as const;

export function isVisitorKey(key: string): boolean {
  return /^sk-or-[A-Za-z0-9_-]{8,256}$/.test(key);
}

export function getApiKey(request: Request): string | undefined {
  if (isForcedDemoMode()) return undefined;
  const key = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  return key && isVisitorKey(key) ? key : undefined;
}

export function isForcedDemoMode(): boolean {
  return process.env.OPENROUTER_DEMO_MODE === "true";
}

export function shouldUseDemo(requestedDemo?: boolean): boolean {
  return requestedDemo !== false || isForcedDemoMode();
}

export function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
}

export function openRouterHeaders(apiKey: string): HeadersInit {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": siteUrl(),
    "X-OpenRouter-Title": "One-Key Studio",
  };
}
