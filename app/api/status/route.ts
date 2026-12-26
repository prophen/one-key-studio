import { isForcedDemoMode } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const liveAvailable = !isForcedDemoMode();
  return Response.json({
    liveAvailable,
    demoDefault: true,
    forcedDemo: isForcedDemoMode(),
  });
}
