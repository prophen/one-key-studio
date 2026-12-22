export type AspectRatio = "16:9" | "9:16" | "1:1";
export type VideoResolution = "480p" | "720p" | "1080p";
export type AudioMode = "tts" | "foley";
export type StageId = "storyboard" | "image" | "video" | "audio";

export type ModelOption = {
  id: string;
  name: string;
  description?: string;
  supportsFoley?: boolean;
  defaultVoice?: string;
  omitVoice?: boolean;
  responseFormats?: string[];
  durations?: number[];
  resolutions?: string[];
  aspectRatios?: string[];
  generateAudioToggle?: boolean;
};

export type ModelsResponse = {
  demoAvailable: boolean;
  liveAvailable: boolean;
  source: "live-catalog" | "curated";
  storyboard: ModelOption[];
  image: ModelOption[];
  video: ModelOption[];
  audio: ModelOption[];
  foley: ModelOption[];
};

export type UsageInfo = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cost?: number | null;
  is_byok?: boolean;
};

export type Telemetry = {
  endpoint: string;
  model: string;
  provider: string | null;
  generationId: string | null;
  latencyMs: number;
  usage: UsageInfo | null;
  demo: boolean;
  note?: string;
};

export type Storyboard = {
  title: string;
  visualPrompt: string;
  motionPrompt: string;
  narrationScript: string;
};

export type StoryboardResponse = {
  storyboard: Storyboard;
  telemetry: Telemetry;
};

export type ImageResponse = {
  imageUrl: string;
  mediaType: string;
  expiresAt: number | null;
  telemetry: Telemetry;
};

export type VideoSubmitResponse = {
  id: string;
  polling_url: string;
  status: string;
  ownershipToken: string;
  telemetry: Telemetry;
};

export type VideoPollResponse = {
  id: string;
  status: string;
  progress: number | null;
  statusDetail: string | null;
  playableUrl: string | null;
  downloadUrl: string | null;
  providerVideoUrl: string | null;
  expiresAt: number | null;
  error: string | null;
  telemetry: Telemetry;
};

export type AudioResponse = {
  audioUrl: string;
  mediaType: string;
  expiresAt: number | null;
  telemetry: Telemetry;
};

export type StageTelemetryMap = Record<StageId, Telemetry | null>;
