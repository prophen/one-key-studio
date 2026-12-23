export function pickFormat(formats: string[] | undefined): string {
  if (!formats?.length) return "mp3";
  if (formats.includes("mp3")) return "mp3";
  if (formats.includes("wav")) return "wav";
  if (formats.includes("pcm")) return "pcm";
  return formats[0] ?? "mp3";
}
