import { shareMetadata } from "@/lib/metadata";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./editing-room.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = shareMetadata(
  "/",
  "One-Key Studio",
  "Turn a voice note or a few lines of text into a narrated short film. Try the free demo or use your own OpenRouter credits.",
  "studio",
  "One-Key Studio: a blue whale rises toward the moon above a lantern boat.",
);

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#07090f] font-sans text-slate-100">{children}</body>
    </html>
  );
}
