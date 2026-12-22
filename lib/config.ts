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

const PLACEHOLDER_KEYS = new Set([
  "your_openrouter_api_key_here",
  "changeme",
  "placeholder",
  "replace_me",
]);

export function getApiKey(): string | undefined {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) return undefined;
  if (PLACEHOLDER_KEYS.has(key.toLowerCase())) return undefined;
  if (key.toLowerCase().includes("your_openrouter_api_key")) return undefined;
  return key;
}

export function isForcedDemoMode(): boolean {
  return process.env.OPENROUTER_DEMO_MODE === "true";
}

export function shouldUseDemo(requestedDemo?: boolean): boolean {
  if (!getApiKey()) return true;
  if (isForcedDemoMode()) return true;
  return Boolean(requestedDemo);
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
