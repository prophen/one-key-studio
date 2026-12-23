# One-Key Studio

One-Key Studio is a developer-focused multimodal demo and runnable cookbook. A single `OPENROUTER_API_KEY` drives a four-stage creative pipeline with live provider and model swapping:

1. Voice note or text brief → storyboard (`POST /api/v1/chat/completions`)
2. Keyframe art (`POST /api/v1/images`)
3. Image-to-video (`POST /api/v1/videos`)
4. Narration or synced Foley (`POST /api/v1/audio/speech`)

The studio is a Next.js App Router app. Demo Mode runs the full flow with zero credits when no key is set, or when you toggle Demo Mode in the top bar.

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

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without a key, the app stays in Demo Mode.

### Demo Mode vs Live Mode

| Mode | When | What happens |
| --- | --- | --- |
| Demo Mode | `OPENROUTER_API_KEY` unset, `OPENROUTER_DEMO_MODE=true`, or the UI toggle | Simulated latency, SVG keyframes, sample clip, WAV narration, telemetry marked **Demo Data** |
| Live Mode | Key present and Demo Mode off | Real OpenRouter calls, provider headers, usage, and signed media URLs |

Live generation limits are per process, not a spending cap. Keep public demos in forced Demo Mode unless you have access controls and a provider-side budget. The browser keeps signed cookies for the latest 32 live video jobs for up to a day. Changing the signing format or rotating the key invalidates existing job cookies.

### Environment

See `.env.example`:

- `OPENROUTER_API_KEY` — server-side OpenRouter key
- `NEXT_PUBLIC_SITE_URL` — sent as `HTTP-Referer`
- `OPENROUTER_DEMO_MODE` — force Demo Mode even if a key is present

Never commit real keys.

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
