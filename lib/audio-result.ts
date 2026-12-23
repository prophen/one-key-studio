import type { AudioMode } from "@/lib/types";

function spokenScript(value: string | null): string {
  return (value ?? "").trim();
}

export function narrationStillMatches(
  resultMode: AudioMode | null,
  resultScript: string | null,
  currentScript: string,
): boolean {
  return resultMode !== "tts" || spokenScript(resultScript) === currentScript.trim();
}

export function shouldDropAudioAfterVisualChange(
  resultMode: AudioMode | null,
  resultScript: string | null,
  currentScript: string,
): boolean {
  if (resultMode === "foley") return true;
  return !narrationStillMatches(resultMode, resultScript, currentScript);
}
