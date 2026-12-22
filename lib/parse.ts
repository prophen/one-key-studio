import type { Storyboard } from "@/lib/types";

export function parseStoryboard(value: unknown): Storyboard {
  if (!value || typeof value !== "object") {
    throw new Error("Storyboard payload was empty");
  }
  const record = value as Record<string, unknown>;
  const title = String(record.title ?? "").trim();
  const visualPrompt = String(record.visualPrompt ?? record.visual_prompt ?? "").trim();
  const motionPrompt = String(record.motionPrompt ?? record.motion_prompt ?? "").trim();
  const narrationScript = String(
    record.narrationScript ?? record.narration_script ?? "",
  ).trim();

  if (!title || !visualPrompt || !motionPrompt || !narrationScript) {
    throw new Error("Storyboard JSON was missing required fields");
  }

  return { title, visualPrompt, motionPrompt, narrationScript };
}

export function jsonError(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}
