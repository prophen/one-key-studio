"use client";

import { useState } from "react";

export default function CopyScript({ source }: { source: string }) {
  const [status, setStatus] = useState<"ready" | "copied" | "manual">("ready");

  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      setStatus("copied");
      window.setTimeout(() => setStatus("ready"), 1500);
    } catch {
      setStatus("manual");
    }
  }

  return (
    <>
      <button type="button" onClick={copy} className="mt-3 rounded-full border border-white/15 px-3 py-1 text-sm">
        {status === "copied" ? "Copied" : "Copy TypeScript"}
      </button>
      {status === "manual" && (
        <label className="mt-3 block text-sm">
          Clipboard unavailable. Select and copy this script:
          <textarea readOnly value={source} onFocus={(event) => event.target.select()} className="block w-full font-mono" />
        </label>
      )}
    </>
  );
}
