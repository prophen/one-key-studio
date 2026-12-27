import { shareMetadata } from "@/lib/metadata";
import Link from "next/link";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import CopyScript from "./CopyScript";

export const metadata = shareMetadata(
  "/cookbook",
  "Studio Cookbook | One-Key Studio",
  "Four TypeScript examples show how to write a storyboard, draw a keyframe, animate a clip and add sound with OpenRouter.",
  "cookbook",
  "Studio Cookbook: a whale swims through a moonlit sky.",
);

const SCRIPTS = [
  {
    file: "01-audio-to-storyboard.ts",
    title: "Audio or text → storyboard",
    detail: "POST /api/v1/chat/completions with input_audio or a text brief.",
  },
  {
    file: "02-generate-keyframe.ts",
    title: "Generate a keyframe",
    detail: "POST /api/v1/images with response_format: \"url\".",
  },
  {
    file: "03-image-to-video.ts",
    title: "Image-to-video",
    detail: "POST /api/v1/videos with frame_images, then poll polling_url. Set FIRST_FRAME_URL to a directly downloadable image URL.",
  },
  {
    file: "04-tts-and-video-foley.ts",
    title: "TTS narration and video Foley",
    detail: "POST /api/v1/audio/speech for speech or video-matched Foley. Rename or move your narration before running Foley. With the same audio format, Foley overwrites cookbook/out/speech.<format>.",
  },
];

export default async function CookbookPage() {
  const scripts = await Promise.all(SCRIPTS.map(async (script) => ({
    ...script,
    source: await readFile(join(process.cwd(), "cookbook", script.file), "utf8"),
  })));
  return (
    <div className="min-h-screen bg-[#07090f] px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl [overflow-wrap:anywhere]">
        <Link href="/" className="text-sm text-cyan-300">
          ← Back to studio
        </Link>
        <h1 className="mt-4 text-3xl font-semibold">One-Key Studio cookbook</h1>
        <p className="mt-3 text-slate-400">
          Four standalone TypeScript scripts that call OpenRouter with Node 20+ native
          fetch. Set <code>OPENROUTER_API_KEY</code>, then run a script with{" "}
          <code>npx tsx cookbook/01-audio-to-storyboard.ts</code>.
        </p>
        <p className="mt-3 text-amber-200">
          These scripts ignore the studio’s Demo Mode. Running them with a live key can spend OpenRouter credits.
        </p>
        <ul className="mt-8 space-y-4">
          {scripts.map((script) => (
            <li
              key={script.file}
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
            >
              <p className="font-medium">{script.title}</p>
              <p className="mt-1 text-sm text-slate-400">{script.detail}</p>
              <code className="mt-2 block text-xs text-cyan-200">cookbook/{script.file}</code>
              <CopyScript source={script.source} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
