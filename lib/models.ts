import { ENDPOINTS, isForcedDemoMode } from "@/lib/config";
import {
  CURATED_AUDIO_MODELS,
  CURATED_FOLEY_MODELS,
  CURATED_IMAGE_MODELS,
  CURATED_STORYBOARD_MODELS,
  CURATED_VIDEO_MODELS,
  DEFAULT_VOICES,
} from "@/lib/curated-models";
import type { ModelOption, ModelsResponse } from "@/lib/types";

type CacheEntry = {
  expiresAt: number;
  value: ModelsResponse;
};

let cache: CacheEntry | null = null;
const TTL_MS = 5 * 60 * 1000;

const VOICE_OPTIONAL_OR_REJECTED = new Set(["qwen/qwen-audio-3.1-tts-next"]);

type CatalogModel = {
  id?: string;
  name?: string;
  description?: string;
  architecture?: { input_modalities?: string[] };
  input_modalities?: Array<
    | string
    | {
        type?: string;
        supported_inputs?: { references?: { min?: number } };
      }
  >;
  supported_frame_images?: string[];
  supported_durations?: number[];
  supported_resolutions?: string[] | null;
  supported_aspect_ratios?: string[] | null;
  generate_audio?: boolean;
  output_modalities?: Array<{
    type?: string;
    supported_parameters?: {
      voice?: { type?: string; values?: string[] };
      response_format?: { type?: string; values?: string[] };
      generate_audio?: { type?: string };
      duration?: { values?: number[] };
      resolution?: { values?: string[] };
      aspect_ratio?: { values?: string[] };
    };
  }>;
};

function asArray(payload: unknown): CatalogModel[] {
  if (Array.isArray(payload)) return payload as CatalogModel[];
  if (payload && typeof payload === "object" && "data" in payload) {
    const data = (payload as { data?: unknown }).data;
    if (Array.isArray(data)) return data as CatalogModel[];
  }
  return [];
}

function modalityTypes(model: CatalogModel): string[] {
  const fromArch = model.architecture?.input_modalities ?? [];
  const fromInput = (model.input_modalities ?? []).map((item) =>
    typeof item === "string" ? item : item.type ?? "",
  );
  return [...fromArch, ...fromInput].filter(Boolean);
}

function isPublicModelId(id: string): boolean {
  return !id.startsWith("@") && !id.startsWith("preset/");
}

function toOption(model: CatalogModel): ModelOption | null {
  if (!model.id || !isPublicModelId(model.id)) return null;
  const speech = model.output_modalities?.find((item) => item.type === "speech");
  const video = model.output_modalities?.find((item) => item.type === "video");
  const voiceValues = speech?.supported_parameters?.voice?.values ?? [];
  const durations = (model.supported_durations ?? video?.supported_parameters?.duration?.values ?? [])
    .filter((value) => value > 0);
  return {
    id: model.id,
    name: model.name || model.id,
    description: model.description,
    supportsFoley: modalityTypes(model).includes("video"),
    defaultVoice: DEFAULT_VOICES[model.id] ?? voiceValues[0],
    omitVoice: VOICE_OPTIONAL_OR_REJECTED.has(model.id),
    responseFormats: speech?.supported_parameters?.response_format?.values,
    durations: durations.length ? durations : undefined,
    resolutions:
      model.supported_resolutions ?? video?.supported_parameters?.resolution?.values ?? undefined,
    aspectRatios:
      model.supported_aspect_ratios ??
      video?.supported_parameters?.aspect_ratio?.values ??
      undefined,
    generateAudioToggle: video?.supported_parameters
      ? Boolean(video.supported_parameters.generate_audio)
      : undefined,
  };
}

function preferCurated(
  live: ModelOption[],
  curated: ModelOption[],
  limit: number,
): ModelOption[] {
  const byId = new Map(live.map((item) => [item.id, item]));
  const preferred = curated
    .map((item) => {
      const liveItem = byId.get(item.id);
      if (!liveItem) return item;
      const defined = Object.entries(liveItem).filter(([, value]) => value !== undefined);
      return { ...item, ...Object.fromEntries(defined), name: liveItem.name || item.name };
    })
    .filter((item, index, arr) => arr.findIndex((x) => x.id === item.id) === index);
  const extras = live.filter((item) => !preferred.some((p) => p.id === item.id));
  return [...preferred, ...extras].slice(0, limit);
}

async function fetchCatalog(url: string): Promise<CatalogModel[]> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    next: { revalidate: 300 },
  });
  if (!response.ok) {
    throw new Error(`Catalog ${url} failed (${response.status})`);
  }
  return asArray(await response.json());
}

function curatedResponse(): ModelsResponse {
  return {
    demoAvailable: true,
    liveAvailable: !isForcedDemoMode(),
    source: "curated",
    storyboard: CURATED_STORYBOARD_MODELS,
    image: CURATED_IMAGE_MODELS,
    video: CURATED_VIDEO_MODELS,
    audio: CURATED_AUDIO_MODELS,
    foley: CURATED_FOLEY_MODELS,
  };
}

export async function getModels(): Promise<ModelsResponse> {
  if (isForcedDemoMode()) return curatedResponse();
  if (cache && cache.expiresAt > Date.now()) {
    return {
      ...cache.value,
      liveAvailable: !isForcedDemoMode(),
    };
  }

  try {
    const [storyboardRaw, imageRaw, videoRaw, speechRaw] = await Promise.all([
      fetchCatalog(ENDPOINTS.chatModels),
      fetchCatalog(ENDPOINTS.imageModels),
      fetchCatalog(ENDPOINTS.videoModels),
      fetchCatalog(ENDPOINTS.speechModels),
    ]);

    const storyboardLive = storyboardRaw
      .map(toOption)
      .filter((item): item is ModelOption => Boolean(item));
    const imageLive = imageRaw
      .filter((model) => {
        const inputs = model.input_modalities ?? [];
        const imageInput = inputs.find(
          (item) => typeof item !== "string" && item.type === "image",
        );
        const minRefs =
          imageInput && typeof imageInput !== "string"
            ? (imageInput.supported_inputs?.references?.min ?? 0)
            : 0;
        return minRefs === 0;
      })
      .map(toOption)
      .filter((item): item is ModelOption => Boolean(item));
    const videoLive = videoRaw
      .filter((model) => (model.supported_frame_images ?? []).includes("first_frame"))
      .map(toOption)
      .filter((item): item is ModelOption => Boolean(item));
    const speechLive = speechRaw
      .map(toOption)
      .filter((item): item is ModelOption => Boolean(item));

    const value: ModelsResponse = {
      demoAvailable: true,
      liveAvailable: !isForcedDemoMode(),
      source: "live-catalog",
      storyboard: preferCurated(storyboardLive, CURATED_STORYBOARD_MODELS, 12),
      image: preferCurated(imageLive, CURATED_IMAGE_MODELS, 16),
      video: preferCurated(videoLive, CURATED_VIDEO_MODELS, 16),
      audio: preferCurated(
        speechLive.filter((item) => !item.supportsFoley),
        CURATED_AUDIO_MODELS,
        16,
      ),
      foley: preferCurated(
        speechLive.filter((item) => item.supportsFoley),
        CURATED_FOLEY_MODELS,
        8,
      ),
    };

    cache = { expiresAt: Date.now() + TTL_MS, value };
    return value;
  } catch {
    const value = curatedResponse();
    cache = { expiresAt: Date.now() + TTL_MS, value };
    return value;
  }
}

export async function findModel(
  stage: keyof Pick<ModelsResponse, "storyboard" | "image" | "video" | "audio" | "foley">,
  id: string,
): Promise<ModelOption | undefined> {
  const models = await getModels();
  return models[stage].find((item) => item.id === id);
}
