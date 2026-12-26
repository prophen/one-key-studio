import { ENDPOINTS, getApiKey, shouldUseDemo } from "@/lib/config";
import { simulateLatency, storyboardFromBrief } from "@/lib/demo";
import {
  demoTelemetry,
  extractJsonObject,
  openRouterFetch,
  readErrorMessage,
  telemetryFromResponse,
} from "@/lib/openrouter";
import { jsonError, parseStoryboard } from "@/lib/parse";
import { enforceLiveRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Body = {
  demoMode?: boolean;
  model?: string;
  brief?: string;
  shortFilm?: boolean;
  audioBase64?: string;
  audioFormat?: string;
};

const SYSTEM_PROMPT = `You are a storyboard writer for a short cinematic clip.
Return ONLY JSON with keys: title, visualPrompt, motionPrompt, narrationScript.
visualPrompt is a detailed still-image prompt. motionPrompt describes camera and subject motion.
narrationScript is 1-3 spoken sentences. Keep everything fictional and creative.`;

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return jsonError("Invalid JSON body");
  }

  const model = body.model?.trim() || "~google/gemini-flash-latest";
  const brief = body.brief?.trim() || "";
  const demo = shouldUseDemo(body.demoMode);

  if (!brief && !body.audioBase64) {
    return jsonError("Provide a text brief or a recorded audio clip");
  }

  if (demo) {
    const latencyMs = await simulateLatency(420, 900);
    const source = brief || "A short spoken scene recorded in the studio.";
    return Response.json({
      storyboard: storyboardFromBrief(source),
      telemetry: demoTelemetry({
        endpoint: "POST /api/v1/chat/completions",
        model,
        latencyMs,
      }),
    });
  }

  const apiKey = getApiKey(request);
  if (!apiKey) return jsonError("Provide your OpenRouter key for Live Mode.", 401);

  const limited = enforceLiveRateLimit(request);
  if (limited) return limited;

  const userContent: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: brief
        ? `Turn this brief into a storyboard JSON object:\n${brief}`
        : "Listen to the voice note and turn it into a storyboard JSON object.",
    },
  ];

  if (body.audioBase64) {
    userContent.push({
      type: "input_audio",
      input_audio: {
        data: body.audioBase64,
        format: body.audioFormat || "wav",
      },
    });
  }

  const startedAt = Date.now();
  const response = await openRouterFetch(apiKey, ENDPOINTS.chat, {
    method: "POST",
    body: JSON.stringify({
      model,
      temperature: 0.7,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: body.shortFilm ? SYSTEM_PROMPT + " For this four-second shot use exactly one original line of five to seven short words, spoken once. No speaker label, directions, repeated phrases or on-screen text. Describe a single continuous action." : SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    return jsonError(await readErrorMessage(response, "Storyboard"), response.status);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
      cost?: number;
    };
    id?: string;
  };

  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    return jsonError("Storyboard model returned no content", 502);
  }

  try {
    const storyboard = parseStoryboard(extractJsonObject(content));
    const telemetry = telemetryFromResponse({
      endpoint: "POST /api/v1/chat/completions",
      model,
      startedAt,
      response,
      usage: payload.usage ?? null,
    });
    if (!telemetry.generationId && payload.id) {
      telemetry.generationId = payload.id;
    }
    return Response.json({ storyboard, telemetry });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to parse storyboard",
      502,
    );
  }
}
