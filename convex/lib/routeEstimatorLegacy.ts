/** Haversine distance in km — legacy heuristic estimates for tests/fallback only. */
function distanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type RouteEstimate = {
  durationMin: number;
  costInr: number;
  transfers: number;
  walkingMin: number;
  usesMetro: boolean;
  legs: Array<{
    mode: string;
    description: string;
    durationSec: number;
    costEstimateInr?: number;
  }>;
  summaryLabel: string;
  confidence: "estimated" | "range";
};

export function estimateDirectBikeTaxi(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
): RouteEstimate {
  const km = distanceKm(originLat, originLng, destLat, destLng);
  const durationMin = Math.round(km * 3.2 + 8);
  const costInr = Math.round(35 + km * 18);
  return {
    durationMin,
    costInr,
    transfers: 0,
    walkingMin: 2,
    usesMetro: false,
    confidence: "estimated",
    summaryLabel: "Estimated direct ride",
    legs: [
      {
        mode: "bike_taxi",
        description: "Estimated direct ride to venue",
        durationSec: durationMin * 60,
        costEstimateInr: costInr,
      },
    ],
  };
}

export function estimateMetroRoute(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
): RouteEstimate {
  const km = distanceKm(originLat, originLng, destLat, destLng);
  const firstMile = Math.min(12, Math.round(km * 0.15 + 6));
  const metroMin = Math.round(km * 2.1 + 10);
  const walkMin = 7;
  const durationMin = firstMile + metroMin + walkMin;
  const costInr = Math.round(45 + km * 4 + 30);
  return {
    durationMin,
    costInr,
    transfers: 1,
    walkingMin: walkMin + 3,
    usesMetro: true,
    confidence: "estimated",
    summaryLabel: "Estimated transit route",
    legs: [
      {
        mode: "bike_taxi",
        description: "Estimated first mile",
        durationSec: firstMile * 60,
        costEstimateInr: 55,
      },
      {
        mode: "metro",
        description: "Estimated transit segment",
        durationSec: metroMin * 60,
        costEstimateInr: 45,
      },
      {
        mode: "walk",
        description: "Estimated walk to venue",
        durationSec: walkMin * 60,
      },
    ],
  };
}

export function pickRoutesForParticipant(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  preferMetro: boolean,
): { primary: RouteEstimate; alternate: RouteEstimate } {
  const direct = estimateDirectBikeTaxi(originLat, originLng, destLat, destLng);
  const metro = estimateMetroRoute(originLat, originLng, destLat, destLng);
  if (preferMetro && metro.durationMin <= direct.durationMin + 12) {
    return { primary: metro, alternate: direct };
  }
  if (direct.durationMin <= metro.durationMin) {
    return { primary: direct, alternate: metro };
  }
  return { primary: metro, alternate: direct };
}
