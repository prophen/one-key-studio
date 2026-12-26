"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  narrationStillMatches,
  shouldDropAudioAfterVisualChange,
} from "@/lib/audio-result";
import { blobToWavBase64 } from "@/lib/browser-audio";
import { authorizationUrl, exchangeCode } from "@/lib/oauth";
import { finishFilm, generateFilm, recipe, waitForShot, type Sources } from "@/lib/film";
import EditingRoom from "./EditingRoom";
import sample from "@/lib/sea-of-stars.json";
import { PRESET_BRIEFS } from "@/lib/demo";
import {
  audioCurl,
  audioTypescript,
  imageCurl,
  imageTypescript,
  storyboardCurl,
  storyboardTypescript,
  videoCurl,
  videoTypescript,
  type SnippetParams,
} from "@/lib/snippets";
import type {
  AspectRatio,
  AudioMode,
  AudioResponse,
  ImageResponse,
  ModelOption,
  ModelsResponse,
  StageId,
  Storyboard,
  StoryboardResponse,
  Telemetry,
  VideoPollResponse,
  VideoSubmitResponse,
} from "@/lib/types";

const SHOT_EXAMPLES = [
  { title: "Paper fox", idea: "A folded paper fox jumps out of a storybook, leaving tiny ink footprints on the white desk." },
  { title: "Night train", idea: "From a train window at midnight, we see a blue whale glide past the moon over a sleeping town." },
  { title: "Pocket garden", idea: "Close up on a brass pocket watch. A tiny red poppy blooms between the ticking gears." },
];

const EMPTY_STORYBOARD: Storyboard = {
  title: "",
  visualPrompt: "",
  motionPrompt: "",
  narrationScript: "",
};

const STAGE_META: Record<
  StageId,
  { label: string; endpoint: string }
> = {
  storyboard: { label: "Storyboard", endpoint: "POST /api/v1/chat/completions" },
  image: { label: "Keyframe", endpoint: "POST /api/v1/images" },
  video: { label: "Clip", endpoint: "POST /api/v1/videos" },
  audio: { label: "Audio", endpoint: "POST /api/v1/audio/speech" },
};

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

function downloadUrl(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
}

export default function StudioApp({ startNew = false }: { startNew?: boolean }) {
  const [sampleOpen, setSampleOpen] = useState(!startNew);
  const [draftStarted, setHasDraft] = useState(false);
  const [models, setModels] = useState<ModelsResponse | null>(null);
  const [liveAvailable, setLiveAvailable] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [showConsent, setShowConsent] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const demoMode = !apiKey;

  const [guided, setGuided] = useState(true);
  const [phase, setPhase] = useState("");
  const [making, setMaking] = useState(false);
  const [sources, setSources] = useState<Sources | null>(null);
  const [film, setFilm] = useState("");
  const submittedFilm = useRef(false);

  useEffect(() => {
    if (film) return () => URL.revokeObjectURL(film);
  }, [film]);

  async function connect(idea: string) {
    setConnecting(true);
    try {
      sessionStorage.setItem("studio.idea", idea);
      window.location.assign(await authorizationUrl(window.location.origin, sessionStorage));
    } catch {
      setConnecting(false);
      setError("Could not start OpenRouter sign-in. Allow session storage and use HTTPS.");
    }
  }

  function beginSignIn() {
    const idea = guided ? brief : "";
    if (window.top === window.self) return void connect(idea);

    // OpenRouter sign-in and its PKCE callback must share a top-level tab.
    const tab = window.open("/?project=new&signin=1", "_blank");
    if (!tab) {
      setError("Allow a new tab for OpenRouter, or open Studio in its own tab.");
      return;
    }
    const ready = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== tab || event.data !== "studio.ready") return;
      window.removeEventListener("message", ready);
      tab.postMessage({ type: "studio.idea", idea }, location.origin);
    };
    window.addEventListener("message", ready);
    window.setTimeout(() => window.removeEventListener("message", ready), 60000);
  }

  const pipelineHeaders = useMemo(() => {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (apiKey) headers.set("Authorization", `Bearer ${apiKey}`);
    return headers;
  }, [apiKey]);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [brief, setBrief] = useState("");
  const ideaRef = useRef<HTMLTextAreaElement>(null);
  const [storyboard, setStoryboard] = useState<Storyboard>(EMPTY_STORYBOARD);
  const [storyboardModel, setStoryboardModel] = useState("~google/gemini-flash-latest");
  const [imageModel, setImageModel] = useState("bytedance-seed/seedream-5-0-flash");
  const [videoModel, setVideoModel] = useState("google/veo-3.1-lite");
  const [audioModel, setAudioModel] = useState("hexgrad/kokoro-82m");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [duration, setDuration] = useState(4);
  const [resolution, setResolution] = useState("720p");
  const [audioMode, setAudioMode] = useState<AudioMode>("tts");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [providerVideoUrl, setProviderVideoUrl] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioResultMode, setAudioResultMode] = useState<AudioMode | null>(null);
  const [audioResultScript, setAudioResultScript] = useState<string | null>(null);
  const [videoStatus, setVideoStatus] = useState<string>("idle");
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState<StageId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mic, setMic] = useState<"idle" | "requesting" | "recording" | "encoding">("idle");
  const [audioClip, setAudioClip] = useState<string | null>(null);
  const hasDraft = draftStarted || Boolean(brief || audioClip || imageUrl || videoUrl || audioUrl) ||
    Object.values(storyboard).some(Boolean);
  const [telemetry, setTelemetry] = useState<Record<StageId, Telemetry | null>>({
    storyboard: null,
    image: null,
    video: null,
    audio: null,
  });
  const [snippetTab, setSnippetTab] = useState<Record<StageId, "ts" | "curl">>({
    storyboard: "ts",
    image: "ts",
    video: "ts",
    audio: "ts",
  });
  const [copied, setCopied] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const params = new URLSearchParams(window.location.search);
      const returning = params.has("code") || params.has("error");
      if (returning) {
        window.history.replaceState(window.history.state, "", window.location.pathname);
        setConnecting(true);
      }
      if (returning || params.get("project") === "new") {
        setSampleOpen(false);
        setHasDraft(returning);
      }
      const [statusRes, modelsRes] = await Promise.all([
        fetch("/api/status"),
        fetch("/api/models"),
      ]);
      const status = (await statusRes.json()) as {
        liveAvailable: boolean;
      };
      const catalog = (await modelsRes.json()) as ModelsResponse;
      if (cancelled) return;
      if (!returning && params.has("signin") && window.opener && status.liveAvailable) {
        const receive = (event: MessageEvent) => {
          if (cancelled || event.source !== window.opener || event.origin !== location.origin ||
              event.data?.type !== "studio.idea" || typeof event.data.idea !== "string") return;
          window.removeEventListener("message", receive);
          window.opener = null;
          setBrief(event.data.idea);
          void connect(event.data.idea);
        };
        window.addEventListener("message", receive);
        window.opener.postMessage("studio.ready", location.origin);
        setShowConsent(true);
      }
      if (returning) {
        try {
          setBrief(sessionStorage.getItem("studio.idea") ?? "");
          sessionStorage.removeItem("studio.idea");
          if (!status.liveAvailable) throw new Error("Demo only");
          const key = await exchangeCode(params, sessionStorage);
          if (cancelled) return;
          setApiKey(key);
          setSampleOpen(false);
        } catch {
          if (cancelled) return;
          setError("OpenRouter wasn’t connected. Try signing in again.");
        }
      }
      setConnecting(false);
      setLiveAvailable(status.liveAvailable);
      setModels(catalog);
      setStoryboardModel(recipe.storyboard);
      if (catalog.image[0]) setImageModel(catalog.image[0].id);
      if (catalog.video[0]) setVideoModel(catalog.video[0].id);
      if (catalog.audio[0]) setAudioModel(catalog.audio[0].id);
    }
    Promise.resolve().then(() => { if (!cancelled) return load(); }).catch((err: unknown) => {
      if (cancelled) return;
      setConnecting(false);
      setError(err instanceof Error ? err.message : "Failed to load models");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.stream.getTracks().forEach((track) => track.stop());
      }
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (videoUrl?.startsWith("blob:")) return () => URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);

  const audioOptions = useMemo(() => {
    if (!models) return [];
    return audioMode === "foley" ? models.foley : models.audio;
  }, [audioMode, models]);

  const selectedAudioModel = audioOptions.some((item) => item.id === audioModel)
    ? audioModel
    : (audioOptions[0]?.id ?? audioModel);
  const selectedAudioOption = audioOptions.find((item) => item.id === selectedAudioModel);
  const selectedVideoOption = (models?.video ?? []).find((item) => item.id === videoModel);
  const videoDurations = (
    selectedVideoOption?.durations?.length ? selectedVideoOption.durations : [4, 6, 8]
  ).toSorted((a, b) => a - b);
  const videoResolutions = selectedVideoOption?.resolutions?.length
    ? selectedVideoOption.resolutions
    : ["720p", "1080p"];
  const videoAspects = selectedVideoOption?.aspectRatios?.length
    ? selectedVideoOption.aspectRatios
    : ["16:9", "9:16"];
  const clipDuration = videoDurations.includes(duration) ? duration : (videoDurations[0] ?? 4);
  const clipResolution = videoResolutions.includes(resolution)
    ? resolution
    : (videoResolutions.includes("720p") ? "720p" : (videoResolutions[0] ?? "720p"));
  const clipAspect = videoAspects.includes(aspectRatio)
    ? aspectRatio
    : (videoAspects[0] ?? "16:9");

  const snippetParams: SnippetParams = {
    storyboardModel,
    imageModel,
    videoModel,
    audioModel: selectedAudioModel,
    audioOption: selectedAudioOption,
    generateAudioToggle: selectedVideoOption?.generateAudioToggle,
    brief,
    visualPrompt: storyboard.visualPrompt,
    motionPrompt: storyboard.motionPrompt,
    narrationScript: storyboard.narrationScript,
    aspectRatio,
    duration: clipDuration,
    resolution: clipResolution,
    imageUrl: !guided && imageUrl && !imageUrl.startsWith("data:") ? imageUrl : "",
    videoUrl: guided ? "" : providerVideoUrl ?? (videoUrl && videoUrl.startsWith("http") ? videoUrl : ""),
    audioMode,
    hasAudioClip: Boolean(audioClip),
  };

  const snippets: Record<StageId, { ts: string; curl: string }> = {
    storyboard: {
      ts: storyboardTypescript(snippetParams),
      curl: storyboardCurl(snippetParams),
    },
    image: { ts: imageTypescript(snippetParams), curl: imageCurl(snippetParams) },
    video: {
      ts: videoTypescript({
        ...snippetParams,
        aspectRatio: (clipAspect as AspectRatio) || snippetParams.aspectRatio,
        duration: clipDuration,
        resolution: clipResolution,
      }),
      curl: videoCurl({
        ...snippetParams,
        aspectRatio: (clipAspect as AspectRatio) || snippetParams.aspectRatio,
        duration: clipDuration,
        resolution: clipResolution,
      }),
    },
    audio: { ts: audioTypescript(snippetParams), curl: audioCurl(snippetParams) },
  };

  const updateTelemetry = (stage: StageId, value: Telemetry) => {
    setTelemetry((prev) => ({ ...prev, [stage]: value }));
  };

  async function startRecording() {
    setError(null);
    setMic("requesting");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        recorder.stream.getTracks().forEach((track) => track.stop());
        mediaRecorderRef.current = null;
        setMic("encoding");
        try {
          setAudioClip(await blobToWavBase64(new Blob(chunks, { type: recorder.mimeType })));
        } catch {
          setError("Could not convert the recording to WAV. Try a text brief instead.");
        } finally {
          setMic("idle");
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setAudioClip(null);
      setMic("recording");
    } catch (err) {
      stream?.getTracks().forEach((track) => track.stop());
      setMic("idle");
      setError(err instanceof DOMException && err.name === "NotAllowedError"
        ? "Allow microphone access or use a text brief."
        : "Microphone unavailable. Check your input device or use a text brief.");
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
    setMic("encoding");
  }

  async function runStoryboard() {
    setBusy("storyboard");
    setError(null);
    try {
      const response = await fetch("/api/pipeline/storyboard", {
        method: "POST",
        headers: pipelineHeaders,
        redirect: "error",
        body: JSON.stringify({
          demoMode,
          model: storyboardModel,
          brief,
          audioBase64: audioClip,
          audioFormat: "wav",
        }),
      });
      const data = await readJson<StoryboardResponse>(response);
      setStoryboard(data.storyboard);
      dropStaleNarration(data.storyboard.narrationScript);
      updateTelemetry("storyboard", data.telemetry);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Storyboard failed");
    } finally {
      setBusy(null);
    }
  }

  function dropStaleNarration(nextScript: string) {
    if (narrationStillMatches(audioResultMode, audioResultScript, nextScript)) return;
    setAudioUrl(null);
    setAudioResultMode(null);
    setAudioResultScript(null);
    setTelemetry((prev) => ({ ...prev, audio: null }));
  }

  function clearClipResults() {
    setVideoError(null);
    setVideoProgress(null);
    if (shouldDropAudioAfterVisualChange(audioResultMode, audioResultScript, storyboard.narrationScript)) {
      setAudioUrl(null);
      setAudioResultMode(null);
      setAudioResultScript(null);
      setTelemetry((prev) => ({ ...prev, video: null, audio: null }));
      return;
    }
    setTelemetry((prev) => ({ ...prev, video: null }));
  }

  async function runImage() {
    setBusy("image");
    setError(null);
    try {
      const response = await fetch("/api/pipeline/image", {
        method: "POST",
        headers: pipelineHeaders,
        redirect: "error",
        body: JSON.stringify({
          demoMode,
          model: imageModel,
          prompt: storyboard.visualPrompt,
          aspectRatio,
        }),
      });
      const data = await readJson<ImageResponse>(response);
      setImageUrl(data.imageUrl);
      setVideoUrl(null);
      setProviderVideoUrl(null);
      setVideoStatus("idle");
      clearClipResults();
      updateTelemetry("image", data.telemetry);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image generation failed");
    } finally {
      setBusy(null);
    }
  }

  const pollVideo = useCallback(
    async (job: VideoSubmitResponse) => {
      const tick = async (): Promise<void> => {
        const response = await fetch("/api/pipeline/video/poll", {
          method: "POST",
          headers: pipelineHeaders,
          redirect: "error",
          body: JSON.stringify({
            demoMode,
            pollingUrl: job.polling_url,
            jobId: job.id,
            model: videoModel,
            ownershipToken: job.ownershipToken,
          }),
        });
        const data = await readJson<VideoPollResponse>(response);
        setVideoStatus(data.status);
        setVideoProgress(data.progress);
        if (data.status === "completed" && data.playableUrl) {
          if (data.playableUrl.startsWith("/api/pipeline/video/proxy?")) {
            const clip = await fetch(data.playableUrl, {
              headers: pipelineHeaders,
              redirect: "error",
              cache: "no-store",
            });
            if (!clip.ok) throw new Error("Unable to load your clip.");
            if (clip.headers.get("content-type")?.includes("application/json")) {
              setVideoUrl((await clip.json()).signedUrl);
            } else {
              setVideoUrl(URL.createObjectURL(await clip.blob()));
            }
          } else {
            setVideoUrl(data.playableUrl);
          }
          setProviderVideoUrl(data.providerVideoUrl);
          setBusy(null);
          return;
        }
        if (["failed", "cancelled", "expired"].includes(data.status)) {
          setBusy(null);
          setVideoError(`Video job ${data.status}. Check OpenRouter Logs for details.`);
          return;
        }
        await new Promise<void>((resolve) => {
          pollTimerRef.current = window.setTimeout(() => resolve(), demoMode ? 700 : 8000);
        });
        await tick();
      };
      await tick();
    },
    [demoMode, videoModel, pipelineHeaders],
  );

  async function runVideo() {
    if (!imageUrl) {
      setError("Generate a keyframe before animating a clip.");
      return;
    }
    setBusy("video");
    setError(null);
    setVideoError(null);
    setVideoProgress(null);
    setVideoStatus("submitting");
    let submitted = false;
    try {
      const response = await fetch("/api/pipeline/video", {
        method: "POST",
        headers: pipelineHeaders,
        redirect: "error",
        body: JSON.stringify({
          demoMode,
          model: videoModel,
          prompt: storyboard.motionPrompt,
          imageUrl,
          duration: clipDuration,
          resolution: clipResolution,
          aspectRatio: clipAspect,
        }),
      });
      if (response.status === 413) {
        throw new Error("Video request too large (413). Use a smaller keyframe or shorter motion prompt.");
      }
      if (!response.headers.get("content-type")?.includes("application/json")) {
        throw new Error(`No video confirmation (HTTP ${response.status}). Check OpenRouter Logs before retrying.`);
      }
      const job = await readJson<VideoSubmitResponse>(response);
      submitted = true;
      setVideoUrl(null);
      setProviderVideoUrl(null);
      clearClipResults();
      updateTelemetry("video", job.telemetry);
      setVideoStatus(job.status);
      await pollVideo(job);
    } catch (err) {
      setBusy(null);
      setVideoStatus(submitted ? "status unavailable" : "submission failed");
      const message = err instanceof Error ? err.message : "Video generation failed";
      setVideoError(submitted ? `${message} The clip was submitted. Check OpenRouter Logs before starting another.` : message);
    }
  }

  async function runAudio() {
    if (audioMode === "foley" && !demoMode && !providerVideoUrl) {
      setError("Live Foley needs the current clip's signed video URL. Generate a new clip first.");
      return;
    }
    setBusy("audio");
    setError(null);
    try {
      const response = await fetch("/api/pipeline/audio", {
        method: "POST",
        headers: pipelineHeaders,
        redirect: "error",
        body: JSON.stringify({
          demoMode,
          model: selectedAudioModel,
          mode: audioMode,
          input:
            audioMode === "foley"
              ? storyboard.motionPrompt || storyboard.narrationScript
              : storyboard.narrationScript,
          videoUrl: audioMode === "foley" ? providerVideoUrl : videoUrl,
          voice: selectedAudioOption?.omitVoice ? undefined : selectedAudioOption?.defaultVoice,
        }),
      });
      const data = await readJson<AudioResponse>(response);
      setAudioUrl(data.audioUrl);
      setAudioResultMode(audioMode);
      setAudioResultScript(audioMode === "tts" ? storyboard.narrationScript.trim() : null);
      updateTelemetry("audio", data.telemetry);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audio generation failed");
    } finally {
      setBusy(null);
    }
  }

  async function copySnippet(stage: StageId, tab: "ts" | "curl") {
    setSnippetTab((prev) => ({ ...prev, [stage]: tab }));
    try {
      await navigator.clipboard.writeText(snippets[stage][tab]);
      setCopied(stage + tab);
    } catch {
      setCopied("failed" + stage);
    }
    window.setTimeout(() => setCopied(null), 1200);
  }

  function startProject(voice?: number) {
    if (hasDraft && !window.confirm("Replace your current project? Unsaved edits will be lost.")) return;
    const copy = voice !== undefined;
    setGuided(!copy);
    setPhase("");
    setSources(null);
    setFilm("");
    submittedFilm.current = false;
    setBrief(copy ? (sample[0].body.messages?.[0].content ?? "") : "");
    const narrationScript = copy ? (sample[voice].body.input ?? "") : "";
    setStoryboard(copy ? {
      title: "Sea of Stars (copy)",
      visualPrompt: sample[0].shot ?? "",
      motionPrompt: sample[3].body.prompt ?? "",
      narrationScript,
    } : EMPTY_STORYBOARD);
    setStoryboardModel(copy ? sample[0].body.model : recipe.storyboard);
    setImageModel(copy ? sample[2].body.model : models?.image[0]?.id ?? sample[1].body.model);
    setVideoModel(copy ? sample[3].body.model : models?.video[0]?.id ?? sample[3].body.model);
    setAudioModel(copy ? sample[voice].body.model : models?.audio[0]?.id ?? sample[4].body.model);
    setAudioClip(null);
    setAudioMode("tts");
    setAspectRatio("16:9");
    setDuration(4);
    setResolution("720p");
    setImageUrl(copy ? "/sample/seed.jpg" : null);
    setProviderVideoUrl(null);
    setVideoUrl(copy ? "/sample/silent.mp4" : null);
    setVideoStatus(copy ? "completed" : "idle");
    setVideoError(null);
    setVideoProgress(null);
    setAudioUrl(copy ? (voice === 4 ? "/sample/kokoro.mp3" : "/sample/voxtral.mp3") : null);
    setAudioResultMode(copy ? "tts" : null);
    setAudioResultScript(copy ? narrationScript : null);
    setError(null);
    setTelemetry({ storyboard: null, image: null, video: null, audio: null });
    setHasDraft(true);
    setSampleOpen(false);
    setShowConsent(false);
    window.scrollTo(0, 0);
  }

  async function makeFilm() {
    if (!apiKey || making || !brief.trim() || film) return;
    if (submittedFilm.current && !sources) return;
    submittedFilm.current = true;
    setMaking(true);
    setError(null);
    let media = sources;
    try {
      if (!media) {
        media = await generateFilm(brief.trim(), pipelineHeaders, {
          step: setPhase, result: updateTelemetry, story: setStoryboard,
          still: setImageUrl, voice: setAudioUrl, clip: setVideoUrl,
        });
        setSources(media);
      }
      setPhase("Checking the shot");
      await waitForShot(media, pipelineHeaders, { step: setPhase, result: updateTelemetry, clip: setVideoUrl });
      setPhase("Combining picture and narration");
      setFilm(await finishFilm(media, pipelineHeaders));
      setPhase("Film ready");
    } catch (err) {
      setPhase(media ? "No finished MP4 yet. You can check this same job again without paying for a new shot."
        : "Stopped. Completed calls may have cost credits. Check OpenRouter Logs before starting another project.");
      setError(err instanceof Error ? err.message : "Could not finish the film.");
    } finally {
      setMaking(false);
    }
  }

  const locked = making || busy !== null || connecting || mic !== "idle";

  return (
    <div className="studio">
      <header className="project-nav">
        <button className="studio-brand" disabled={locked} onClick={() => setSampleOpen(true)}>
          <span className="sr-only">One-Key Studio</span>
        </button>
        <button disabled={locked} onClick={() => startProject()}>+ New project</button>
        <small className="ml-auto">{demoMode ? (!sampleOpen && guided ? "Not connected" : "Free preview") : "Live · your credits"}</small>
        <button className="account" disabled={locked} onClick={() => {
          if (demoMode) setShowConsent(!showConsent);
          else setApiKey("");
          setError(null);
          window.scrollTo(0, 0);
        }}>
          {!demoMode ? "Disconnect" : showConsent ? "Cancel" : "Connect OpenRouter"}
        </button>
      </header>
      <div className="mx-auto max-w-[1440px] space-y-4 px-[3%]">
          {connecting && <p role="status">Connecting to OpenRouter…</p>}
          {showConsent && (
            <section className="space-y-3 rounded-lg border border-amber-300/30 bg-amber-300/5 p-5 text-sm">
              <h2 className="font-semibold">Live generations spend your OpenRouter credits.</h2>
              <p className="text-slate-300">
                Sign in at OpenRouter to authorize a new key. We suggest a $1 limit and one-hour expiry;
                you can change both there. Signing in keeps your new film idea, but clears generated files and manual edits.
              </p>
              <p className="text-slate-300">
                This tab holds the key in memory and sends it through the studio server for live requests.
                Disconnecting or reloading clears it here. You can revoke it in{" "}
                <a className="text-amber-200 underline" href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">OpenRouter settings</a>.
              </p>
              <button type="button" disabled={!liveAvailable || locked} onClick={beginSignIn}
                className="rounded-lg bg-amber-200 px-4 py-2 font-medium text-slate-950">
                {liveAvailable ? "Continue to OpenRouter" : "Sign-in disabled in this private preview"}
              </button>
            </section>
          )}
          {error ? (
            <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
              {error}
            </div>
          ) : null}

      </div>
      {sampleOpen ? (
        <>
          {hasDraft && <button className="room-link mx-[3%] mt-3" onClick={() => setSampleOpen(false)}>Return to draft</button>}
          <EditingRoom onCopy={startProject} />
        </>
      ) : (
        <>
          <nav className="mx-auto flex max-w-[1440px] flex-wrap gap-5 px-4 pt-5 text-sm">
            <button className="room-link" disabled={locked} onClick={() => setSampleOpen(true)}>Open Sea of Stars sample</button>
            <a className="room-link" href="/cookbook">Cookbook</a>
            <button className="room-link lg:hidden" onClick={() => setInspectorOpen(true)}>Inspector</button>
          </nav>
          <main className="mx-auto grid max-w-[1440px] gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="min-w-0 space-y-5">
          {guided ? (
            <article className="space-y-4 rounded-lg border border-[#353b42] bg-[#1b2026] p-5">
              <h1 className="text-2xl font-semibold">{storyboard.title || "New film"}</h1>
              {film ? (
                <>
                  <video className="w-full rounded-md" src={film} controls playsInline />
                  <a className="room-link" href={film} download="studio-film.mp4">Download narrated MP4</a>
                </>
              ) : (
                <>
                  <label className="block" htmlFor="idea">What happens in your shot?</label>
                  <textarea ref={ideaRef} id="idea" value={brief} maxLength={1000} disabled={making || !!phase}
                    onChange={event => { setBrief(event.target.value); setHasDraft(true); }}
                    placeholder="A paper fox steps off the page and into the snow."
                    className="min-h-32 w-full rounded-md border border-[#515860] bg-[#15191e] p-4" />
                  {!phase && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                      <span className="text-[#b7bec5]">Try an example:</span>
                      {SHOT_EXAMPLES.map(({ title, idea }) => (
                        <button key={title} type="button" className="room-link" disabled={locked}
                          onClick={() => {
                            if (brief && brief !== idea && !window.confirm(`Replace your current idea with this example?\n\n${idea}`)) return;
                            setBrief(idea);
                            setHasDraft(true);
                            ideaRef.current?.focus();
                          }}>
                          {title}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="text-sm text-[#b7bec5]">Gemini writes one line. Kokoro reads it. Seedream draws the first frame and Veo animates it. You get one narrated 720p MP4.</p>
                  <p className="text-sm">About $0.15 in OpenRouter credits for a 4-second shot. Estimate based on sample rates, not a cap. No automatic retries.</p>
                  {demoMode ? (
                    <button className="edit-copy" disabled={locked || !liveAvailable}
                      onClick={() => { setShowConsent(true); window.scrollTo(0, 0); }}>
                      Connect OpenRouter to make this film
                    </button>
                  ) : !phase || making || sources ? (
                    <button className="edit-copy" disabled={locked || !brief.trim()} onClick={makeFilm}>
                      {making ? "Making film…" : sources ? "Check shot and finish · Free" : "Make film · about $0.15"}
                    </button>
                  ) : null}
                  {!phase && <button className="room-link text-sm" disabled={locked} onClick={() => setGuided(false)}>
                    Choose models and run steps manually
                  </button>}
                </>
              )}
              <p role="status" className="text-[#ffcc76]">{phase}</p>
              {storyboard.narrationScript && <p>{storyboard.narrationScript}</p>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {!film && imageUrl && <img className="w-full rounded-md" alt="Generated first frame" src={imageUrl} />}
              {!film && !making && audioUrl && <audio controls src={audioUrl} />}
              {!film && !making && videoUrl && <video controls playsInline src={videoUrl} />}
            </article>
          ) : <>
          <StageCard
            index="01"
            title="Voice note or text brief → storyboard"
            subtitle="Chat Completions with input_audio or text, returned as editable JSON."
          >
            <div className="flex flex-wrap gap-2">
              {PRESET_BRIEFS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setBrief(preset.brief)}
                  className="rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-sm hover:border-amber-300/50"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <textarea
              value={brief}
              onChange={(event) => setBrief(event.target.value)}
              placeholder="Describe a fictional scene, or record a short voice note."
              className="mt-3 min-h-28 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm outline-none focus:border-amber-300/50"
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <ModelSelect
                label="Storyboard model"
                value={storyboardModel}
                options={models?.storyboard ?? []}
                onChange={setStoryboardModel}
              />
              {mic === "recording" ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="rounded-md bg-rose-500 px-4 py-2 text-sm font-medium"
                >
                  Stop recording
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  disabled={mic !== "idle" || busy !== null}
                  className="rounded-md border border-white/15 px-4 py-2 text-sm"
                >
                  {mic === "requesting" ? "Waiting for microphone…" : mic === "encoding"
                    ? "Preparing WAV…" : audioClip ? "Re-record voice note" : "Record voice note"}
                </button>
              )}
              {audioClip ? (
                <span className="text-xs text-amber-200">
                  WAV clip ready · <button type="button" className="underline" onClick={() => setAudioClip(null)}>Remove</button>
                </span>
              ) : null}
              <button
                type="button"
                disabled={connecting || busy !== null || mic !== "idle"}
                onClick={runStoryboard}
                className="ml-auto rounded-md bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
              >
                {busy === "storyboard" ? "Writing storyboard…" : "Generate storyboard"}
              </button>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <Field
                label="Title"
                value={storyboard.title}
                onChange={(value) => setStoryboard((prev) => ({ ...prev, title: value }))}
              />
              <Field
                label="Narration script"
                value={storyboard.narrationScript}
                onChange={(value) => {
                  setStoryboard((prev) => ({ ...prev, narrationScript: value }));
                  dropStaleNarration(value);
                }}
                multiline
              />
              <Field
                label="Visual prompt"
                value={storyboard.visualPrompt}
                onChange={(value) =>
                  setStoryboard((prev) => ({ ...prev, visualPrompt: value }))
                }
                multiline
              />
              <Field
                label="Motion prompt"
                id="motion-prompt"
                value={storyboard.motionPrompt}
                onChange={(value) =>
                  setStoryboard((prev) => ({ ...prev, motionPrompt: value }))
                }
                multiline
              />
            </div>
          </StageCard>

          <StageCard
            index="02"
            title="Keyframe art"
            subtitle="POST /api/v1/images with response_format url, plus a b64_json fallback."
          >
            <div className="flex flex-wrap items-center gap-3">
              <ModelSelect
                label="Image model"
                value={imageModel}
                options={models?.image ?? []}
                onChange={setImageModel}
              />
              <label className="text-sm text-slate-300">
                Aspect
                <select
                  value={aspectRatio}
                  onChange={(event) => setAspectRatio(event.target.value as AspectRatio)}
                  className="ml-2 rounded-lg border border-white/10 bg-black/40 px-2 py-1"
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="1:1">1:1</option>
                </select>
              </label>
              <button
                type="button"
                disabled={busy !== null || !storyboard.visualPrompt}
                onClick={runImage}
                className="ml-auto rounded-md bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
              >
                {busy === "image" ? "Rendering keyframe…" : "Generate keyframe"}
              </button>
            </div>
            {imageUrl ? (
              <div className="mt-4 overflow-hidden rounded-lg border border-white/10 bg-black/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt={storyboard.title || "Generated keyframe"}
                  className="mx-auto max-h-[560px] w-full object-contain"
                />
                <div className="flex justify-end p-3">
                  <button
                    type="button"
                    onClick={() => downloadUrl(imageUrl, "one-key-keyframe.png")}
                    className="rounded-md border border-white/15 px-3 py-1 text-sm"
                  >
                    Download image
                  </button>
                </div>
              </div>
            ) : (
              <EmptyPreview label="Keyframe preview lands here." />
            )}
          </StageCard>

          <StageCard
            index="03"
            title="Image-to-video"
            subtitle="Async POST /api/v1/videos with first_frame, then poll until completed."
          >
            <div className="flex flex-wrap items-center gap-3">
              <ModelSelect
                label="Video model"
                value={videoModel}
                options={models?.video ?? []}
                onChange={setVideoModel}
              />
              <label className="text-sm text-slate-300">
                Duration
                <select
                  value={clipDuration}
                  onChange={(event) => setDuration(Number(event.target.value))}
                  className="ml-2 rounded-lg border border-white/10 bg-black/40 px-2 py-1"
                >
                  {videoDurations.map((value) => (
                    <option key={value} value={value}>
                      {value}s
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-300">
                Resolution
                <select
                  value={clipResolution}
                  onChange={(event) => setResolution(event.target.value)}
                  className="ml-2 rounded-lg border border-white/10 bg-black/40 px-2 py-1"
                >
                  {videoResolutions.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={busy !== null || !imageUrl}
                onClick={runVideo}
                className="ml-auto rounded-md bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
              >
                {busy === "video" ? "Animating…" : "Generate clip"}
              </button>
            </div>
            <p className="mt-3 text-sm text-slate-400">
              Status: <span className="text-amber-200">{videoStatus}</span>
              {videoProgress !== null ? ` · ${videoProgress}%` : ""}
            </p>
            {videoError && (
              <div className="mt-2 text-sm text-rose-200">
                <p role="alert">{videoError}</p>
                {videoStatus === "submission failed" && (
                  <a href="#motion-prompt" className="mt-2 inline-block underline">Edit motion prompt</a>
                )}
              </div>
            )}
            {videoUrl ? (
              <div className="mt-4 overflow-hidden rounded-lg border border-white/10 bg-black/40">
                {videoStatus !== "completed" && <p className="p-2 text-sm">Previous clip</p>}
                <video src={videoUrl} playsInline controls className="w-full" />
                <div className="flex justify-end p-3">
                  <a
                    href={videoUrl}
                    download="one-key-clip.mp4"
                    className="rounded-md border border-white/15 px-3 py-1 text-sm"
                  >
                    Download video
                  </a>
                </div>
              </div>
            ) : (
              <EmptyPreview label="Animated clip preview lands here." />
            )}
          </StageCard>

          <StageCard
            index="04"
            title="Narration or synced Foley"
            subtitle="POST /api/v1/audio/speech for TTS, or video_url Foley on Seed Audio 1.5."
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex rounded-md border border-white/10 p-1 text-sm">
                <button
                  type="button"
                  onClick={() => setAudioMode("tts")}
                  className={`rounded-md px-3 py-1 ${audioMode === "tts" ? "bg-white/10" : ""}`}
                >
                  TTS Narration
                </button>
                <button
                  type="button"
                  onClick={() => setAudioMode("foley")}
                  className={`rounded-md px-3 py-1 ${audioMode === "foley" ? "bg-white/10" : ""}`}
                >
                  Video-Matched Foley
                </button>
              </div>
              <ModelSelect
                label="Audio model"
                value={selectedAudioModel}
                options={audioOptions}
                onChange={setAudioModel}
              />
              <button
                type="button"
                disabled={
                  busy !== null ||
                  !storyboard.narrationScript ||
                  (audioMode === "foley" && !videoUrl) ||
                  (audioMode === "foley" && !demoMode && !providerVideoUrl)
                }
                onClick={runAudio}
                className="ml-auto rounded-md bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
              >
                {busy === "audio" ? "Scoring audio…" : "Generate audio"}
              </button>
            </div>
            {audioMode === "foley" && !videoUrl ? (
              <p className="mt-3 text-sm text-amber-200">Generate a clip before adding Foley.</p>
            ) : null}
            {videoUrl ? (
              <video src={videoUrl} playsInline controls className="mt-4 w-full rounded-lg border border-white/10" />
            ) : null}
            {audioUrl && narrationStillMatches(audioResultMode, audioResultScript, storyboard.narrationScript) ? (
              <div className="mt-4 rounded-lg border border-white/10 bg-black/30 p-4">
                <audio src={audioUrl} controls className="w-full" />
                <div className="mt-3 flex justify-end">
                  <a
                    href={audioUrl}
                    download={audioUrl.startsWith("/sample/") ? "one-key-audio.mp3" : "one-key-audio.wav"}
                    className="rounded-md border border-white/15 px-3 py-1 text-sm"
                  >
                    Download audio
                  </a>
                </div>
              </div>
            ) : (
              <EmptyPreview label="Narration or Foley playback lands here." />
            )}
          </StageCard>
          </>}
        </section>

        <aside className="hidden lg:block">
          <Inspector
            telemetry={telemetry}
            snippets={snippets}
            snippetTab={snippetTab}
            copied={copied}
            onCopy={copySnippet}
            models={{ storyboardModel, imageModel, videoModel, audioModel: selectedAudioModel }}
          />
        </aside>
      </main>
        </>
      )}

      {inspectorOpen ? (
        <div className="fixed inset-0 z-30 bg-black/70 p-4 lg:hidden">
          <div className="ml-auto h-full max-w-md overflow-auto rounded-3xl bg-[#0b1020] p-4">
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={() => setInspectorOpen(false)}>
                Close
              </button>
            </div>
            <Inspector
              telemetry={telemetry}
              snippets={snippets}
              snippetTab={snippetTab}
              copied={copied}
              onCopy={copySnippet}
              models={{ storyboardModel, imageModel, videoModel, audioModel: selectedAudioModel }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StageCard(props: {
  index: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <article className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 shadow-[0_0_80px_rgba(8,47,73,0.25)]">
      <p className="text-xs uppercase tracking-[0.24em] text-amber-300/80">Stage {props.index}</p>
      <h2 className="mt-1 text-lg font-semibold">{props.title}</h2>
      <p className="mb-4 text-sm text-slate-400">{props.subtitle}</p>
      {props.children}
    </article>
  );
}

function ModelSelect(props: {
  label: string;
  value: string;
  options: ModelOption[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm text-slate-300 sm:flex-row sm:items-center">
      {props.label}
      <select
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        className="min-w-0 max-w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 sm:max-w-[240px]"
      >
        {props.options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Field(props: {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  return (
    <label className="block text-xs uppercase tracking-[0.18em] text-slate-400">
      {props.label}
      {props.multiline ? (
        <textarea
          id={props.id}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          className="mt-2 min-h-24 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm normal-case tracking-normal text-slate-100 outline-none focus:border-amber-300/50"
        />
      ) : (
        <input
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm normal-case tracking-normal text-slate-100 outline-none focus:border-amber-300/50"
        />
      )}
    </label>
  );
}

function EmptyPreview({ label }: { label: string }) {
  return (
    <div className="mt-4 rounded-lg border border-dashed border-white/10 px-4 py-10 text-center text-sm text-slate-500">
      {label}
    </div>
  );
}

function Inspector(props: {
  telemetry: Record<StageId, Telemetry | null>;
  snippets: Record<StageId, { ts: string; curl: string }>;
  snippetTab: Record<StageId, "ts" | "curl">;
  copied: string | null;
  onCopy: (stage: StageId, tab: "ts" | "curl") => void;
  models: {
    storyboardModel: string;
    imageModel: string;
    videoModel: string;
    audioModel: string;
  };
}) {
  const modelFor: Record<StageId, string> = {
    storyboard: props.models.storyboardModel,
    image: props.models.imageModel,
    video: props.models.videoModel,
    audio: props.models.audioModel,
  };

  return (
    <div className="space-y-3 rounded-3xl border border-white/10 bg-[#0b1020] p-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-auto">
      <div>
        <p className="text-xs uppercase tracking-[0.24em] text-amber-300/80">Live pipeline inspector</p>
        <h2 className="text-lg font-semibold">Every call, one key</h2>
      </div>
      {(Object.keys(STAGE_META) as StageId[]).map((stage) => {
        const item = props.telemetry[stage];
        const tab = props.snippetTab[stage];
        return (
          <section key={stage} className="rounded-lg border border-white/10 bg-black/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">{STAGE_META[stage].label}</h3>
              {item?.demo ? (
                <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-[11px] text-amber-200">
                  Demo Data
                </span>
              ) : null}
            </div>
            <dl className="mt-2 space-y-1 text-xs text-slate-300">
              <Row label="Endpoint" value={item?.endpoint ?? STAGE_META[stage].endpoint} />
              <Row label="Model" value={modelFor[stage]} />
              {item && item.model !== modelFor[stage] ? <Row label="Last run" value={item.model} /> : null}
              <Row label="Provider" value={item?.provider ?? "—"} />
              <Row label="Generation" value={item?.generationId ?? "—"} />
              <Row label="Latency" value={item ? `${item.latencyMs} ms` : "—"} />
              <Row
                label="Usage"
                value={
                  item?.usage
                    ? `${item.usage.total_tokens ?? "—"} tok · ${item.usage.cost == null ? "cost unavailable" : "$" + item.usage.cost}`
                    : "—"
                }
              />
            </dl>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => props.onCopy(stage, "ts")}
                className={`rounded-md px-2 py-1 text-[11px] ${tab === "ts" ? "bg-white/10" : "text-slate-400"}`}
              >
                {props.copied === stage + "ts" ? "Copied TypeScript" : "Copy TypeScript"}
              </button>
              <button
                type="button"
                onClick={() => props.onCopy(stage, "curl")}
                className={`rounded-md px-2 py-1 text-[11px] ${tab === "curl" ? "bg-white/10" : "text-slate-400"}`}
              >
                {props.copied === stage + "curl" ? "Copied curl" : "Copy curl"}
              </button>
              {props.copied === "failed" + stage ? <span role="alert">Select and copy the code below.</span> : null}
            </div>
            <pre className="mt-2 max-h-40 overflow-auto rounded-xl bg-black/40 p-2 text-[10px] leading-4 text-slate-300">
              {props.snippets[stage][tab]}
            </pre>
          </section>
        );
      })}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-mono text-[11px] [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}
