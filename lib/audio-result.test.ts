import assert from "node:assert/strict";
import test from "node:test";
import { shouldDropAudioAfterVisualChange } from "@/lib/audio-result";
import { storyboardCurl, storyboardTypescript } from "@/lib/snippets";

test("narration survives a new keyframe or clip, Foley does not", () => {
  assert.equal(shouldDropAudioAfterVisualChange("tts"), false);
  assert.equal(shouldDropAudioAfterVisualChange(null), false);
  assert.equal(shouldDropAudioAfterVisualChange("foley"), true);
});

test("voice-note snippets read a WAV file instead of embedding base64", () => {
  const params = {
    storyboardModel: "~google/gemini-flash-latest",
    imageModel: "image",
    videoModel: "video",
    audioModel: "audio",
    brief: "A firefly librarian",
    visualPrompt: "",
    motionPrompt: "",
    narrationScript: "",
    aspectRatio: "16:9" as const,
    duration: 4,
    resolution: "720p",
    imageUrl: "",
    videoUrl: "",
    audioMode: "tts" as const,
    hasAudioClip: true,
  };

  const typescript = storyboardTypescript(params);
  const curl = storyboardCurl(params);
  assert.match(typescript, /AUDIO_PATH/);
  assert.match(typescript, /readFile/);
  assert.doesNotMatch(typescript, /AUDIO_BASE64/);
  assert.match(curl, /AUDIO_PATH/);
  assert.match(curl, /--data-binary @-/);
  assert.doesNotMatch(curl, /AUDIO_BASE64/);
  assert.ok(curl.length < 4000);
});
