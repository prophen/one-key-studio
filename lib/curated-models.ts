import type { ModelOption } from "@/lib/types";

export const CURATED_STORYBOARD_MODELS: ModelOption[] = [
  {
    id: "~google/gemini-flash-latest",
    name: "Google: Gemini Flash Latest",
    description: "Fast multimodal model with audio input",
  },
  {
    id: "google/gemini-4-hydrogen",
    name: "Google: Gemini 4 Hydrogen",
    description: "Low-cost multimodal Gemini",
  },
  {
    id: "google/gemini-helium",
    name: "Google: Gemini Helium",
    description: "Efficient audio-capable chat model",
  },
  {
    id: "xiaomi/mimo-v2.6-flash-mopd",
    name: "Xiaomi: MiMo-V2.6-Flash",
    description: "Inexpensive multimodal option",
  },
];

export const CURATED_IMAGE_MODELS: ModelOption[] = [
  {
    id: "bytedance-seed/seedream-5-0-flash",
    name: "ByteDance Seed: Seedream 5.0 Flash",
    description: "Fast, lower-cost keyframes",
  },
  {
    id: "black-forest-labs/flux.2-klein-4b",
    name: "Black Forest Labs: FLUX.2 Klein 4B",
    description: "Compact FLUX image model",
  },
  {
    id: "google/gemini-2.5-flash-image",
    name: "Google: Nano Banana (Gemini 2.5 Flash Image)",
    description: "Quick image generation",
  },
  {
    id: "bytedance-seed/seedream-4.5",
    name: "ByteDance Seed: Seedream 4.5",
    description: "Reliable cinematic stills",
  },
  {
    id: "qwen/qwen-image-2.1-turbo",
    name: "Qwen: Qwen Image 2.1 Turbo",
    description: "Turbo image generation",
  },
];

export const CURATED_VIDEO_MODELS: ModelOption[] = [
  {
    id: "google/veo-3.1-lite",
    name: "Google: Veo 3.1 Lite",
    description: "Lower-cost image-to-video, 4s / 720p",
    durations: [4, 6, 8],
    resolutions: ["720p", "1080p"],
    aspectRatios: ["16:9", "9:16"],
    generateAudioToggle: true,
  },
  {
    id: "bytedance/seedance-2.0-fast",
    name: "ByteDance: Seedance 2.0 Fast",
    description: "Fast first-frame animation",
    durations: [4, 5, 6, 7, 8],
    resolutions: ["480p", "720p"],
    aspectRatios: ["16:9", "9:16", "1:1"],
    generateAudioToggle: true,
  },
  {
    id: "x-ai/grok-imagine-video",
    name: "SpaceXSI: Grok Imagine Video",
    description: "Short clips from a first frame",
    durations: [4, 5, 6, 8],
    resolutions: ["480p", "720p"],
    aspectRatios: ["16:9", "9:16", "1:1"],
    generateAudioToggle: true,
  },
  {
    id: "google/veo-3.1-fast",
    name: "Google: Veo 3.1 Fast",
    description: "Faster Veo image-to-video",
    durations: [4, 6, 8],
    resolutions: ["720p", "1080p"],
    aspectRatios: ["16:9", "9:16"],
    generateAudioToggle: true,
  },
];

export const CURATED_AUDIO_MODELS: ModelOption[] = [
  {
    id: "hexgrad/kokoro-82m",
    name: "hexgrad: Kokoro 82M",
    description: "Lightweight TTS",
    defaultVoice: "af_heart",
    responseFormats: ["mp3", "pcm"],
  },
  {
    id: "mistralai/voxtral-mini-tts-2603",
    name: "Mistral: Voxtral Mini TTS",
    description: "Expressive mini TTS",
    defaultVoice: "en_paul_neutral",
    responseFormats: ["mp3", "pcm"],
  },
  {
    id: "google/gemini-2.5-flash-tts",
    name: "Google: Gemini 2.5 Flash TTS",
    description: "Fast Gemini speech",
    defaultVoice: "Kore",
    responseFormats: ["wav", "pcm"],
  },
  {
    id: "minimax/speech-2.8-turbo",
    name: "MiniMax: Speech 2.8 Turbo",
    description: "Turbo narration",
    defaultVoice: "English_expressive_narrator",
    responseFormats: ["mp3", "pcm"],
  },
];

export const CURATED_FOLEY_MODELS: ModelOption[] = [
  {
    id: "bytedance-seed/seed-audio-1-5",
    name: "ByteDance Seed: Seed Audio 1.5",
    description: "Video-matched Foley, speech, and ambience",
    supportsFoley: true,
  },
];

export const DEFAULT_VOICES: Record<string, string> = {
  "hexgrad/kokoro-82m": "af_heart",
  "mistralai/voxtral-mini-tts-2603": "en_paul_neutral",
  "google/gemini-2.5-flash-tts": "Kore",
  "google/gemini-3.8-flash-lite-tts": "Kore",
  "google/gemini-3.8-flash-tts": "Kore",
  "minimax/speech-2.8-turbo": "English_expressive_narrator",
  "minimax/speech-2.8-hd": "English_expressive_narrator",
  "elevenlabs/eleven-flash-v2.5": "sarah",
  "x-ai/grok-voice-tts-1.0": "eve",
  "deepgram/aura-2": "aura-2-thalia-en",
};
