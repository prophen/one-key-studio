import { getApiKey, openRouterHeaders } from "@/lib/config";
import type { Telemetry, UsageInfo } from "@/lib/types";

export function headerValue(headers: Headers, name: string): string | null {
  return headers.get(name) ?? headers.get(name.toLowerCase());
}

export function telemetryFromResponse(params: {
  endpoint: string;
  model: string;
  startedAt: number;
  response: Response;
  usage?: UsageInfo | null;
  demo?: boolean;
  note?: string;
}): Telemetry {
  return {
    endpoint: params.endpoint,
    model: params.model,
    provider: headerValue(params.response.headers, "X-Provider-Name"),
    generationId:
      headerValue(params.response.headers, "X-Generation-Id") ??
      headerValue(params.response.headers, "x-generation-id"),
    latencyMs: Date.now() - params.startedAt,
    usage: params.usage ?? null,
    demo: Boolean(params.demo),
    note: params.note,
  };
}

export function demoTelemetry(params: {
  endpoint: string;
  model: string;
  latencyMs: number;
}): Telemetry {
  return {
    endpoint: params.endpoint,
    model: params.model,
    provider: "Demo Data",
    generationId: `demo-${Math.random().toString(36).slice(2, 10)}`,
    latencyMs: params.latencyMs,
    usage: { cost: 0, total_tokens: 0 },
    demo: true,
    note: "Demo Data",
  };
}

export async function readErrorMessage(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const json = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof json.error === "string") return json.error;
    if (json.error?.message) return json.error.message;
  } catch {
    // keep raw text
  }
  return text.slice(0, 500) || `OpenRouter request failed (${response.status})`;
}

export async function openRouterFetch(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set");
  }

  return fetch(url, {
    ...init,
    headers: {
      ...openRouterHeaders(apiKey),
      ...(init.headers ?? {}),
    },
    redirect: "error",
  });
}

export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("Model did not return JSON");
  }
}
