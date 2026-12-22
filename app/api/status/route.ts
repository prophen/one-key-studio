import { getApiKey, isForcedDemoMode } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const liveAvailable = Boolean(getApiKey()) && !isForcedDemoMode();
  return Response.json({
    liveAvailable,
    demoDefault: !liveAvailable,
    forcedDemo: isForcedDemoMode(),
  });
}
