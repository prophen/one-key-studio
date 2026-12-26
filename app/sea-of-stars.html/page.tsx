import StudioApp from "@/components/StudioApp";
import { shareMetadata } from "@/lib/metadata";

export const metadata = shareMetadata(
  "/sea-of-stars.html",
  "Sea of Stars · One-Key Studio",
  "A whale swims down from the stars. Watch the four-second film, compare the two keyframes and listen to both narrators.",
  "sea-of-stars",
  "Sea of Stars: a whale scatters starlight over a boat beneath a golden moon.",
);

export default function SeaOfStars() {
  return <StudioApp />;
}
