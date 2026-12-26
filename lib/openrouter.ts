import { openRouterHeaders } from "@/lib/config";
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

export async function readErrorMessage(response: Response, stage: string): Promise<string> {
  if (response.status === 401) return "OpenRouter rejected your key. Check it and reconnect.";
  if (response.status === 402) return "Not enough OpenRouter credits for this request.";
  const prefix = `${stage}: OpenRouter request failed (${response.status}).`;
  if ([400, 403, 404].includes(response.status)) {
    // Provider messages can contain private inputs or credentials. Only show fixed hints.
    const body = await response.json().catch(() => null);
    if (stage === "Video") {
      const type = body?.error?.metadata?.error_type ?? body?.error?.error_type ?? body?.error_type;
      switch (type) {
        case "invalid_image":
          return `${prefix} The provider could not decode the keyframe.`;
        case "image_download_failed":
          return `${prefix} OpenRouter could not download the keyframe.`;
        case "image_too_large":
          return `${prefix} The keyframe exceeds the provider’s size limit.`;
        case "image_too_small":
          return `${prefix} The keyframe is below the provider’s minimum dimensions.`;
        case "unsupported_image_format":
          return `${prefix} The provider does not support this keyframe format.`;
        case "invalid_prompt":
          return `${prefix} Review the motion prompt before submitting again.`;
        case "string_too_long":
          return `${prefix} An input exceeds the provider’s length limit.`;
      }
    }
    const message = [body?.error?.message, body?.error, body?.error?.metadata?.raw, body?.message]
      .filter((value) => typeof value === "string").join(" ");
    if (message) {
      if (stage === "Video" && /\bzdr\b|zero[ -]data[ -]retention/i.test(message)) {
        return `${prefix} OpenRouter cannot generate video under Zero Data Retention. Keep your privacy settings and use the free preview.`;
      }
      if (/spend(ing)? limit|key limit|budget exceeded/i.test(message)) {
        return `${prefix} Check your key’s spending limit and any pending charges in OpenRouter.`;
      }
      if (/aspect[_ ]ratio|resolution|duration/i.test(message)) {
        return `${prefix} Choose a supported size, aspect ratio or duration.`;
      }
      if (/frame_images|image_url|download image|invalid reference url|first.frame/i.test(message)) {
        return `${prefix} The first frame could not be used. Try a fresh keyframe.`;
      }
      if (/moderation|content policy|safety filter/i.test(message)) {
        return `${prefix} Review the prompt and media for content restrictions.`;
      }
      if (/invalid model|model .*not supported|no endpoints/i.test(message)) {
        return `${prefix} Choose another model for this stage.`;
      }
    }
  }
  if (stage === "Video" && response.status === 400) {
    return "OpenRouter rejected the video request (400). The exact reason is unknown. Keep your keyframe and simplify the motion prompt to one action, or choose another video model. A new generation may cost credits.";
  }
  return `${prefix} Check the selected model and inputs.`;
}

export async function openRouterFetch(
  apiKey: string,
  url: string,
  init: RequestInit,
): Promise<Response> {
  return fetch(url, {
    cache: "no-store",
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
