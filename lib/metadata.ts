import type { Metadata } from "next";

export function shareMetadata(
  path: string,
  title: string,
  description: string,
  image: string,
  alt: string,
): Metadata {
  const origin = new URL("https://one-key-studio.vercel.app");
  const url = new URL(path, origin);
  const images = [{ url: new URL(`/share/${image}.jpg`, origin), width: 1200, height: 630, alt }];
  return {
    metadataBase: origin,
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "One-Key Studio", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
