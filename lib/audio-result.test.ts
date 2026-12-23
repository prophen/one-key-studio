import assert from "node:assert/strict";
import test from "node:test";
import {
  narrationStillMatches,
  shouldDropAudioAfterVisualChange,
} from "@/lib/audio-result";
import { storyboardCurl, storyboardTypescript } from "@/lib/snippets";

test("narration survives a new keyframe or clip, Foley does not", () => {
  assert.equal(shouldDropAudioAfterVisualChange("tts", "Meet the firefly librarian.", "Meet the firefly librarian."), false);
  assert.equal(shouldDropAudioAfterVisualChange(null, null, "Meet the firefly librarian."), false);
  assert.equal(shouldDropAudioAfterVisualChange("foley", null, "Meet the firefly librarian."), true);
});

test("changed narration is dropped after a visual step", () => {
  assert.equal(
    shouldDropAudioAfterVisualChange("tts", "Meet the firefly librarian.", "Meet the moon gardener."),
    true,
  );
  assert.equal(narrationStillMatches("tts", "Meet the firefly librarian.", "Meet the moon gardener."), false);
  assert.equal(narrationStillMatches("tts", "Meet the firefly librarian.", "Meet the firefly librarian."), true);
  assert.equal(narrationStillMatches("foley", null, "Meet the moon gardener."), true);
});

test("leading and trailing whitespace do not discard matching narration", () => {
  const spoken = "Meet the firefly librarian.";
  assert.equal(narrationStillMatches("tts", spoken, `  ${spoken}\n`), true);
  assert.equal(narrationStillMatches("tts", `\n${spoken}  `, spoken), true);
  assert.equal(shouldDropAudioAfterVisualChange("tts", spoken, `${spoken} `), false);
  assert.equal(shouldDropAudioAfterVisualChange("tts", ` ${spoken}`, spoken), false);
  assert.equal(shouldDropAudioAfterVisualChange("foley", spoken, spoken), true);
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
