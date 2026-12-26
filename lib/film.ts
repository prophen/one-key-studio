import type { AudioResponse, ImageResponse, StageId, Storyboard, StoryboardResponse, Telemetry, VideoPollResponse, VideoSubmitResponse } from "./types";

export const recipe = {
  storyboard: "google/gemini-4-hydrogen",
  image: "bytedance-seed/seedream-5-0-flash",
  video: "google/veo-3.1-lite",
  audio: "hexgrad/kokoro-82m",
};

export type Sources = { job: VideoSubmitResponse; narration: string };
type Events = {
  step: (message: string) => void;
  result: (stage: StageId, telemetry: Telemetry) => void;
  story: (value: Storyboard) => void;
  still: (url: string) => void;
  voice: (url: string) => void;
  clip: (url: string) => void;
};

async function post(path: string, headers: Headers, body: object) {
  if (!headers.has("Authorization")) throw new Error("Connect OpenRouter first.");
  const response = await fetch("/api/pipeline/" + path, {
    method: "POST", headers, redirect: "error", cache: "no-store",
    body: JSON.stringify({ ...body, demoMode: false }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || "Studio could not confirm this step.");
  }
  return response;
}

export async function generateFilm(brief: string, headers: Headers, events: Events): Promise<Sources> {
  async function call<T extends { telemetry: Telemetry }>(stage: StageId, body: object): Promise<T> {
    const response = await post(stage, headers, { model: recipe[stage], ...body });
    const data: T = await response.json();
    if (data.telemetry.demo !== false) throw new Error("Live generation is unavailable.");
    events.result(stage, data.telemetry);
    return data;
  }

  events.step("Writing the scene");
  const { storyboard } = await call<StoryboardResponse>("storyboard", { brief, shortFilm: true });
  events.story(storyboard);
  if (storyboard.narrationScript.split(/\s+/).length > 9 || storyboard.narrationScript.length > 90) {
    throw new Error("The model wrote too much dialogue for one shot. Stopped before generating media.");
  }

  events.step("Recording the line");
  const voice = await call<AudioResponse>("audio", {
    input: storyboard.narrationScript, mode: "tts", voice: "af_heart", inline: true,
  });
  events.voice(voice.audioUrl);
  events.step("Painting the first frame");
  const still = await call<ImageResponse>("image", { prompt: storyboard.visualPrompt, aspectRatio: "16:9" });
  events.still(still.imageUrl);
  events.step("Sending the shot to Veo");
  const job = await call<VideoSubmitResponse>("video", {
    imageUrl: still.imageUrl, prompt: storyboard.motionPrompt, duration: 4, resolution: "720p", aspectRatio: "16:9",
  });

  const sources = { job, narration: voice.audioUrl };
  return sources;
}

export async function waitForShot({ job }: Sources, headers: Headers, events: Pick<Events, "result" | "clip" | "step">) {
  for (let i = 0; i < 120; i++) {
    const response = await post("video/poll", headers, {
      pollingUrl: job.polling_url, jobId: job.id, ownershipToken: job.ownershipToken, model: recipe.video,
    });
    const data: VideoPollResponse = await response.json();
    if (data.telemetry.demo || data.id !== job.id) throw new Error("Unexpected video job.");
    if (data.status === "completed") {
      events.result("video", { ...job.telemetry, usage: data.telemetry.usage ?? job.telemetry.usage });
      if (data.providerVideoUrl) events.clip(data.providerVideoUrl);
      return;
    }
    if (["failed", "cancelled", "canceled", "expired"].includes(data.status)) throw new Error("Veo job " + data.status);
    events.step("Animating the shot" + (data.progress == null ? "…" : " · " + data.progress + "%"));
    await new Promise(resolve => setTimeout(resolve, 6000));
  }
  throw new Error("The shot is still pending. Check OpenRouter Logs.");
}

export async function finishFilm(sources: Sources, headers: Headers) {
  const exportHeaders = new Headers(headers);
  exportHeaders.set("X-Clip-Id", sources.job.id);
  exportHeaders.set("X-Clip-Token", sources.job.ownershipToken);
  exportHeaders.set("X-Clip-Poll", sources.job.polling_url);
  const response = await post("finish", exportHeaders, { narration: sources.narration });
  if (!response.headers.get("content-type")?.startsWith("video/mp4")) throw new Error("No MP4 received.");
  return URL.createObjectURL(await response.blob());
}
