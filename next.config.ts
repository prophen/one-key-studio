import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/pipeline/video": ["./public/sample/seed.jpg"],
    "/api/pipeline/finish": [
      "./node_modules/ffmpeg-static/ffmpeg",
      "./node_modules/@ffprobe-installer/linux-x64/ffprobe",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
