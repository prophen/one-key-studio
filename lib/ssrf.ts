import { OPENROUTER_HOSTS } from "@/lib/config";

export function assertOpenRouterHttpsUrl(
  raw: string,
  pathPrefix: string,
): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Invalid URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("URL must use https");
  }

  if (parsed.port || parsed.username || parsed.password || !OPENROUTER_HOSTS.has(parsed.hostname)) {
    throw new Error("URL host is not an allowed OpenRouter host");
  }

  if (!parsed.pathname.startsWith(pathPrefix)) {
    throw new Error("URL path is not an allowed OpenRouter video path");
  }

  return parsed;
}
