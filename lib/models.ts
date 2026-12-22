import { ENDPOINTS, getApiKey } from "@/lib/config";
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
  output_modalities?: Array<{
    type?: string;
    supported_parameters?: {
      voice?: { type?: string; values?: string[] };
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

function toOption(model: CatalogModel): ModelOption | null {
  if (!model.id) return null;
  const voiceValues =
    model.output_modalities?.find((item) => item.type === "speech")
      ?.supported_parameters?.voice?.values ?? [];
  return {
    id: model.id,
    name: model.name || model.id,
    description: model.description,
    supportsFoley: modalityTypes(model).includes("video"),
    defaultVoice: DEFAULT_VOICES[model.id] ?? voiceValues[0],
  };
}

function preferCurated(
  live: ModelOption[],
  curated: ModelOption[],
  limit: number,
): ModelOption[] {
  const byId = new Map(live.map((item) => [item.id, item]));
  const preferred = curated
    .map((item) => byId.get(item.id) ?? item)
    .filter((item, index, arr) => arr.findIndex((x) => x.id === item.id) === index);
  const extras = live.filter((item) => !preferred.some((p) => p.id === item.id));
  return [...preferred, ...extras].slice(0, limit);
}

async function fetchCatalog(url: string): Promise<CatalogModel[]> {
  const headers: HeadersInit = { Accept: "application/json" };
  const key = getApiKey();
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  const response = await fetch(url, { headers, next: { revalidate: 300 } });
  if (!response.ok) {
    throw new Error(`Catalog ${url} failed (${response.status})`);
  }
  return asArray(await response.json());
}

function curatedResponse(): ModelsResponse {
  return {
    demoAvailable: true,
    liveAvailable: Boolean(getApiKey()),
    source: "curated",
    storyboard: CURATED_STORYBOARD_MODELS,
    image: CURATED_IMAGE_MODELS,
    video: CURATED_VIDEO_MODELS,
    audio: CURATED_AUDIO_MODELS,
    foley: CURATED_FOLEY_MODELS,
  };
}

export async function getModels(): Promise<ModelsResponse> {
  if (cache && cache.expiresAt > Date.now()) {
    return {
      ...cache.value,
      liveAvailable: Boolean(getApiKey()),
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
      liveAvailable: Boolean(getApiKey()),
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
