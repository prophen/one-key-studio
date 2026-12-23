# One-Key Studio cookbook

Standalone Node 20+ scripts for the four OpenRouter modalities used by the studio. Each file uses native `fetch` and reads `OPENROUTER_API_KEY` from the environment.

## Setup

```bash
export OPENROUTER_API_KEY=your_openrouter_api_key_here
npm install
```

Run a script with `tsx`:

```bash
npx tsx cookbook/01-audio-to-storyboard.ts
npx tsx cookbook/02-generate-keyframe.ts
# Use the signed image URL printed by stage 2 (or a public image).
FIRST_FRAME_URL="https://example.com/keyframe.png" npx tsx cookbook/03-image-to-video.ts
npx tsx cookbook/04-tts-and-video-foley.ts
```

Outputs land in `cookbook/out/` when a script writes media.

## Index

| Script | Endpoint | What it shows |
| --- | --- | --- |
| `01-audio-to-storyboard.ts` | `POST /api/v1/chat/completions` | Text brief or `input_audio` → JSON storyboard |
| `02-generate-keyframe.ts` | `POST /api/v1/images` | `response_format: "url"` with `b64_json` handling |
| `03-image-to-video.ts` | `POST /api/v1/videos` | `frame_images` first frame + `polling_url` loop |
| `04-tts-and-video-foley.ts` | `POST /api/v1/audio/speech` | TTS narration, plus optional `video_url` Foley |

## Low-cost defaults

- Storyboard: `~google/gemini-flash-latest`
- Keyframe: `bytedance-seed/seedream-5-0-flash`
- Video: `google/veo-3.1-lite` at 4s / 720p / 16:9
- Narration: `hexgrad/kokoro-82m`
- Foley: `bytedance-seed/seed-audio-1-5`

Every script calls the live API and can spend credits. Keep clips short. Treat signed URLs as secrets; use a public video URL for Foley, not a local file or an authenticated download.

## Optional inputs

```bash
BRIEF="An origami crane folding itself on a sunlit desk" npx tsx cookbook/01-audio-to-storyboard.ts
AUDIO_PATH=./voice-note.wav npx tsx cookbook/01-audio-to-storyboard.ts
FIRST_FRAME_URL=https://example.com/keyframe.png npx tsx cookbook/03-image-to-video.ts
VIDEO_URL=https://example.com/clip.mp4 npx tsx cookbook/04-tts-and-video-foley.ts
```
