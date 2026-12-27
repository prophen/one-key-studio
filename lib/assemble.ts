import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const bundled = process.platform === "linux" && process.arch === "x64";
const encoder = bundled ? join(process.cwd(), "node_modules/ffmpeg-static/ffmpeg") : "ffmpeg";
const probe = bundled ? join(process.cwd(), "node_modules/@ffprobe-installer/linux-x64/ffprobe") : "ffprobe";
const run = promisify(execFile);
const limits = { timeout: 30000, maxBuffer: 64000, killSignal: "SIGKILL" as const };
const input = (format: string, path: string) => ["-protocol_whitelist", "file", "-f", format, "-i", path];

async function seconds(format: string, path: string) {
  const { stdout } = await run(probe, [
    "-v", "error", ...input(format, path), "-show_entries", "format=duration", "-of", "csv=p=0",
  ], limits);
  const duration = Number(stdout);
  if (!(duration > 0 && duration <= 20)) throw new Error("Invalid duration");
  return duration;
}

export async function assemble(video: Buffer, narration: Buffer) {
  const dir = await mkdtemp(join(tmpdir(), "studio-"));
  try {
    const clip = join(dir, "clip.mp4");
    const voice = join(dir, "voice.mp3");
    const film = join(dir, "film.mp4");
    await Promise.all([writeFile(clip, video), writeFile(voice, narration)]);
    const motion = await seconds("mov", clip);
    const speech = await seconds("mp3", voice);
    // Play the entire take once. Slow the picture only when the line needs more time.
    const stretch = Math.max(1, (speech + 0.35) / motion);
    // Keep the complete MP4 under the function response limit, including AAC and container overhead.
    const rate = Math.min(5400, Math.floor(28500 / (motion * stretch)));
    await run(encoder, [
      "-nostdin", "-v", "error", "-threads", "2", ...input("mov", clip), ...input("mp3", voice),
      "-map", "0:v:0", "-map", "1:a:0", "-map_metadata", "-1",
      "-vf", "setpts=(PTS-STARTPTS)*" + stretch + ",fps=30", "-af", "adelay=150:all=1,apad,atrim=duration=" + motion * stretch,
      "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-pix_fmt", "yuv420p",
      "-maxrate", rate + "k", "-bufsize", "1400k",
      "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart", film,
    ], limits);
    return await readFile(film);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
