import type { AudioMode } from "@/lib/types";

export function shouldDropAudioAfterVisualChange(
  resultMode: AudioMode | null,
  resultScript: string | null,
  currentScript: string,
): boolean {
  if (resultMode === "foley") return true;
  if (resultMode === "tts") return resultScript !== currentScript;
  return false;
}

export function narrationStillMatches(
  resultMode: AudioMode | null,
  resultScript: string | null,
  currentScript: string,
): boolean {
  return resultMode !== "tts" || resultScript === currentScript;
}
