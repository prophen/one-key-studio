import type { AudioMode } from "@/lib/types";

export function shouldDropAudioAfterVisualChange(resultMode: AudioMode | null): boolean {
  return resultMode === "foley";
}
