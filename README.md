# One-Key Studio

New film turns an editable idea into a four-second narrated MP4. Paper fox, Night train and Pocket garden fill the idea field. Confirm before replacing a draft. The Make film button starts generation using the visitor’s OpenRouter credits after sign-in.

Open Sea of Stars to explore a saved sample and inspect its model calls. The cookbook has standalone examples for each stage.

## Architecture

```mermaid
flowchart LR
  UI[Studio UI] --> SB["/api/pipeline/storyboard"]
  UI --> IMG["/api/pipeline/image"]
  UI --> VID["/api/pipeline/video"]
  UI --> POLL["/api/pipeline/video/poll"]
  UI --> AUD["/api/pipeline/audio"]
  UI --> MOD["/api/models"]

  SB --> C["POST /api/v1/chat/completions"]
  IMG --> I["POST /api/v1/images"]
  VID --> V["POST /api/v1/videos"]
  POLL --> P["GET polling_url"]
  AUD --> S["POST /api/v1/audio/speech"]
  MOD --> M["Images / videos / speech catalogs"]

  C --> OR[OpenRouter]
  I --> OR
  V --> OR
  P --> OR
  S --> OR
  M --> OR
```

Live video jobs return a `polling_url`. The poll route accepts only `https` URLs on `openrouter.ai`, `eu.openrouter.ai`, or `us.openrouter.ai`. If a completed job exposes `unsigned_urls` instead of signed `urls`, playback goes through `/api/pipeline/video/proxy`.

## Quickstart

Linux x64 uses bundled FFmpeg and FFprobe. On other platforms install both tools on PATH before starting Studio (on macOS, run `brew install ffmpeg`). Development and production builds check the tools before generation.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Try the sample for free or connect OpenRouter to generate a new film. The displayed estimate uses sample rates. Visitors can set a spending limit at OpenRouter.

### Environment

- `OPENROUTER_API_KEY` is for the standalone cookbook scripts. Studio routes use the visitor’s bearer token.
- `NEXT_PUBLIC_SITE_URL` supplies the HTTP referer.
- `OPENROUTER_DEMO_MODE=true` disables live calls.

## Cookbook

The `/cookbook` directory holds four standalone TypeScript scripts that use Node 20+ native `fetch`:

| Script | Stage |
| --- | --- |
| [`cookbook/01-audio-to-storyboard.ts`](cookbook/01-audio-to-storyboard.ts) | Voice or text → storyboard JSON |
| [`cookbook/02-generate-keyframe.ts`](cookbook/02-generate-keyframe.ts) | Keyframe with `response_format: "url"` |
| [`cookbook/03-image-to-video.ts`](cookbook/03-image-to-video.ts) | First-frame video job + polling |
| [`cookbook/04-tts-and-video-foley.ts`](cookbook/04-tts-and-video-foley.ts) | TTS narration or `video_url` Foley |

```bash
export OPENROUTER_API_KEY=your_openrouter_api_key_here
npx tsx cookbook/01-audio-to-storyboard.ts
```

More detail: [`cookbook/README.md`](cookbook/README.md). The studio also links to `/cookbook`.

## Low-cost model tips

- Storyboard: `~google/gemini-flash-latest` or `google/gemini-4-hydrogen`
- Keyframes: `bytedance-seed/seedream-5-0-flash` or `black-forest-labs/flux.2-klein-4b`
- Video: `google/veo-3.1-lite` at **4s, 720p, 16:9**
- Narration: `hexgrad/kokoro-82m`
- Foley: `bytedance-seed/seed-audio-1-5` (needs a public video URL)

`GET /api/models` caches OpenRouter capability catalogs for five minutes and uses curated lists if the catalogs are unreachable.

## Scripts

```bash
npm run lint
npx next typegen
npx tsc --noEmit
npm run build
```

## License

MIT
