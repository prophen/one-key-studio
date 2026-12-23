import type { AspectRatio, Storyboard } from "@/lib/types";
import { synthesizeToneWav, wavDataUrl } from "@/lib/wav";

export const PRESET_BRIEFS = [
  {
    id: "greenhouse",
    label: "Firefly librarian",
    brief:
      "A midnight greenhouse where a firefly librarian shelves glowing seed-books while moths read by lantern light.",
  },
  {
    id: "arcade",
    label: "Rainy retro arcade",
    brief:
      "A rainy retro arcade handheld powering on, pixel rain sliding down the plastic shell as the title screen blooms.",
  },
  {
    id: "origami",
    label: "Origami crane",
    brief:
      "An origami crane folding itself on a sunlit desk, paper wings catching dust motes beside a cooling cup of tea.",
  },
] as const;

const PRESET_STORYBOARDS: Record<string, Storyboard> = {
  greenhouse: {
    title: "The Midnight Seed Library",
    visualPrompt:
      "Cinematic still of a glass greenhouse at midnight, a tiny firefly librarian placing luminous seed-books onto mossy shelves, moths reading under paper lanterns, teal and gold lighting, shallow depth of field.",
    motionPrompt:
      "Slow dolly through the greenhouse as fireflies drift between shelves, lantern light breathing softly, moth wings stirring dust in the humid air.",
    narrationScript:
      "After midnight, the greenhouse keeps its own library. A firefly librarian shelves the day's seeds, and the moths read until dawn.",
  },
  arcade: {
    title: "Pocket Storm Boot",
    visualPrompt:
      "Close-up of a translucent retro handheld on a wet windowsill, rain streaking the plastic, CRT-like title screen flickering awake, neon magenta and cyan reflections.",
    motionPrompt:
      "Rain ticks across the handheld as the power LED blooms, pixel rain slides down the screen, and the camera eases into the glowing display.",
    narrationScript:
      "Rain on the glass, a thumb on the power switch, and a pocket arcade wakes up like it never slept.",
  },
  origami: {
    title: "Paper Wings, Warm Desk",
    visualPrompt:
      "Sunlit wooden desk, a white origami crane mid-fold, paper fibers visible, tea steam curling, dust motes in a warm shaft of morning light.",
    motionPrompt:
      "The crane finishes its last fold, lifts one wing, and the camera drifts as dust motes swirl through the sunbeam.",
    narrationScript:
      "On a quiet desk, paper remembers the sky. One crease, then another, and the crane is ready to stand.",
  },
};

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickPalette(seed: number): [string, string, string] {
  const palettes: Array<[string, string, string]> = [
    ["#123047", "#7dd3fc", "#fbbf24"],
    ["#2e1065", "#e9d5ff", "#fb7185"],
    ["#14532d", "#86efac", "#fde68a"],
    ["#4a044e", "#f5d0fe", "#67e8f9"],
    ["#7c2d12", "#fdba74", "#fef3c7"],
  ];
  return palettes[seed % palettes.length] ?? palettes[0];
}

export function storyboardFromBrief(brief: string): Storyboard {
  const normalized = brief.toLowerCase();
  if (normalized.includes("greenhouse") || normalized.includes("firefly")) {
    return PRESET_STORYBOARDS.greenhouse;
  }
  if (normalized.includes("arcade") || normalized.includes("handheld")) {
    return PRESET_STORYBOARDS.arcade;
  }
  if (normalized.includes("origami") || normalized.includes("crane")) {
    return PRESET_STORYBOARDS.origami;
  }

  const titleBase = brief.trim().split(/[.!?]/)[0]?.slice(0, 48) || "Untitled Scene";
  return {
    title: titleBase.replace(/^\w/, (c) => c.toUpperCase()),
    visualPrompt: `Cinematic keyframe of: ${brief.trim()}. Rich lighting, filmic composition, highly detailed, no text.`,
    motionPrompt: `Gentle cinematic motion that brings this scene to life: ${brief.trim()}. Slow camera move, natural atmosphere.`,
    narrationScript: `A short scene unfolds: ${brief.trim()}`,
  };
}

export function demoKeyframeSvg(prompt: string, aspect: AspectRatio): string {
  const seed = hashString(prompt + aspect);
  const [bg, accent, glow] = pickPalette(seed);
  const width = aspect === "9:16" ? 720 : aspect === "1:1" ? 1024 : 1280;
  const height = aspect === "9:16" ? 1280 : aspect === "1:1" ? 1024 : 720;
  const title = prompt.slice(0, 72).replace(/[<>&]/g, "");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="55%" stop-color="${accent}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <radialGradient id="r" cx="50%" cy="38%" r="50%">
      <stop offset="0%" stop-color="${glow}" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="${bg}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <circle cx="${width * 0.5}" cy="${height * 0.36}" r="${Math.min(width, height) * 0.26}" fill="url(#r)"/>
  <rect x="${width * 0.1}" y="${height * 0.64}" width="${width * 0.8}" height="${height * 0.22}" rx="24" fill="#020617" fill-opacity="0.45" stroke="${accent}" stroke-opacity="0.8"/>
  <text x="50%" y="${height * 0.72}" text-anchor="middle" fill="${glow}" font-family="Georgia, serif" font-size="${Math.round(width * 0.03)}">Demo Data · Keyframe</text>
  <text x="50%" y="${height * 0.79}" text-anchor="middle" fill="#f8fafc" font-family="ui-sans-serif, system-ui" font-size="${Math.round(width * 0.02)}">${title}</text>
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export function demoNarrationUrl(kind: "tts" | "foley"): string {
  const wav =
    kind === "foley"
      ? synthesizeToneWav({
          durationSec: 3.2,
          frequencies: [180, 240, 90],
          noise: 0.12,
        })
      : synthesizeToneWav({
          durationSec: 2.8,
          frequencies: [330, 392, 494],
        });
  return wavDataUrl(wav);
}

export async function simulateLatency(minMs: number, maxMs: number): Promise<number> {
  const latency = minMs + Math.floor(Math.random() * (maxMs - minMs));
  await new Promise((resolve) => setTimeout(resolve, latency));
  return latency;
}
