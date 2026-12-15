/**
 * Heuristic route fallback — ONLY when ALLOW_HEURISTIC_ROUTE_FALLBACK=true.
 * Clearly labelled as estimated, not live Google data.
 */
import type { NormalizedRoute, TravelMode } from "../google/types";
import { distanceKm } from "../google/places";

function estimateDurationSec(km: number, mode: TravelMode): number {
  switch (mode) {
    case "WALK":
      return Math.round(km * 12 * 60);
    case "TRANSIT":
      return Math.round(km * 3.5 * 60 + 600);
    case "BICYCLE":
      return Math.round(km * 4 * 60);
    case "TWO_WHEELER":
      return Math.round(km * 3 * 60 + 300);
    default:
      return Math.round(km * 2.8 * 60 + 480);
  }
}

export function buildHeuristicRoutes(
  origins: Array<{ lat: number; lng: number; key: string }>,
  destinations: Array<{ lat: number; lng: number; key: string }>,
  modes: TravelMode[],
): NormalizedRoute[] {
  const fetchedAt = Date.now();
  const routes: NormalizedRoute[] = [];
  for (const o of origins) {
    for (const d of destinations) {
      const km = distanceKm(o.lat, o.lng, d.lat, d.lng);
      for (const mode of modes) {
        routes.push({
          provider: "mock",
          originKey: o.key,
          destinationKey: d.key,
          travelMode: mode,
          durationSeconds: estimateDurationSec(km, mode),
          distanceMeters: Math.round(km * 1000),
          condition: "HEURISTIC_FALLBACK",
          sourceFetchedAt: fetchedAt,
        });
      }
    }
  }
  return routes;
}
