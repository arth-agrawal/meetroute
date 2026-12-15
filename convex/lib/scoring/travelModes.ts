import type { NormalizedRoute, TravelMode } from "../../providers/google/types";
import { meetupModeExclusion } from "../planningLimits";

export const PREFERENCE_TOLERANCE_MINUTES = 5;
const SHORT_WALK_MINUTES = 10;
const SHORT_WALK_TOLERANCE_MINUTES = 3;

export function getPreferredMode(modes?: string[]): TravelMode | undefined {
  switch (modes?.[0]?.toUpperCase()) {
    case "DRIVE":
    case "CAR":
      return "DRIVE";
    case "WALK":
    case "WALKING":
      return "WALK";
    case "BIKE_TAXI":
    case "TWO_WHEELER":
      return "TWO_WHEELER";
    case "TRANSIT":
    case "BUS":
    case "METRO":
    case "PUBLIC_TRANSPORT":
      return "TRANSIT";
  }
}

export function suggestTravelRoute(
  routes: NormalizedRoute[],
  preferredMode?: TravelMode,
  walkLimitMinutes?: number,
): NormalizedRoute | null {
  const byTime = routes
    .filter((route) => Number.isFinite(route.durationSeconds) && route.durationSeconds >= 0 &&
      !meetupModeExclusion(route.travelMode, route.durationSeconds, walkLimitMinutes))
    .sort((a, b) => a.durationSeconds - b.durationSeconds);
  const providerRoutes = byTime.filter((route) => route.provider !== "mock");
  const choices = providerRoutes.length > 0 ? providerRoutes : byTime;
  const fastest = choices[0];
  if (!fastest) return null;

  const preferred = choices.find((route) => route.travelMode === preferredMode);
  if (preferred && preferred.durationSeconds - fastest.durationSeconds <= PREFERENCE_TOLERANCE_MINUTES * 60) {
    return preferred;
  }

  const shortWalk = choices.find((route) =>
    route.travelMode === "WALK" &&
    route.durationSeconds <= SHORT_WALK_MINUTES * 60 &&
    route.durationSeconds - fastest.durationSeconds <= SHORT_WALK_TOLERANCE_MINUTES * 60,
  );
  return shortWalk ?? fastest;
}
