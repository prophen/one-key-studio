import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream } from "node:fs";

if (process.platform === "linux" && process.arch === "x64") {
  const tools = {
    "node_modules/ffmpeg-static/ffmpeg": "e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99",
    "node_modules/@ffprobe-installer/linux-x64/ffprobe": "576c21674291ec1948d507ea8ab0d78eb6621a0be8c6f1a6db0f50c5fcb1e0f9",
  };
  for (const [path, expected] of Object.entries(tools)) {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    if (hash.digest("hex") !== expected) throw new Error("Unexpected media binary: " + path);
    execFileSync(path, ["-version"]);
  }
} else if (process.env.VERCEL) {
  throw new Error("The film editor requires a Linux x64 build.");
} else {
  for (const binary of ["ffmpeg", "ffprobe"]) {
    try {
      execFileSync(binary, ["-version"]);
    } catch {
      throw new Error("Install FFmpeg and FFprobe on PATH before starting Studio.");
    }
  }
}
