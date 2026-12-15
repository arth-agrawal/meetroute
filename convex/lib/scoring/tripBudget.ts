import { estimateFare } from "../../providers/mobility/estimates";
import { meetupModeExclusion } from "../planningLimits";

export type FareRange = { min: number; max: number };

export function estimateTripFare(route: {
  travelMode: string; distanceMeters?: number; durationSeconds: number; provider?: string; transitFareInr?: number;
}): FareRange | undefined {
  if (route.travelMode === "WALK") return { min: 0, max: 0 };
  if (route.travelMode === "TRANSIT") {
    if (route.transitFareInr != null) return { min: route.transitFareInr, max: route.transitFareInr };
    if (route.provider !== "mock" || route.distanceMeters == null) return undefined;
    const base = Math.round(10 + route.distanceMeters / 1000 * 2);
    return { min: base, max: base + 20 };
  }
  const paidMode = route.travelMode === "TWO_WHEELER" ? "bike_taxi" : route.travelMode === "DRIVE" ? "cab" : undefined;
  if (!paidMode || route.distanceMeters == null) return undefined;
  const { fareMinInr, fareMaxInr } = estimateFare({
    distanceMeters: route.distanceMeters, durationSeconds: route.durationSeconds, mode: paidMode,
  });
  return { min: fareMinInr, max: fareMaxInr };
}

export function tripExclusion(
  mode: string,
  seconds: number,
  fare: FareRange | undefined,
  limits?: { allowedModes?: string[]; maxMinutes?: number; maxBudgetInr?: number; maxWalkingMinutes?: number },
) {
  if (limits?.allowedModes && !limits.allowedModes.includes(mode)) return "Mode off";
  const modeExclusion = meetupModeExclusion(mode, seconds, limits?.maxWalkingMinutes);
  if (modeExclusion) return modeExclusion;
  if (limits?.maxMinutes != null && seconds > limits.maxMinutes * 60) return "Over time limit";
  if (limits?.maxBudgetInr != null) {
    if (!fare) return "Fare unconfirmed";
    if (fare.max > limits.maxBudgetInr) return "Over budget";
  }
}

export function sumFares(fares: (FareRange | undefined)[]): FareRange | undefined {
  if (fares.length === 0) return undefined;
  let min = 0;
  let max = 0;
  for (const fare of fares) {
    if (!fare) return undefined;
    min += fare.min;
    max += fare.max;
  }
  return { min, max };
}

export function estimateOuting(
  transport: FareRange | undefined,
  price: { min: number; max?: number } | undefined,
  venueType: string,
  groupSize: number,
) {
  const dining = venueType.endsWith("restaurant") || ["cafe", "coffee_shop", "bakery"].includes(venueType);
  if (!transport || !dining || price?.max == null || groupSize < 1) return undefined;
  return { min: transport.min + price.min * groupSize, max: transport.max + price.max * groupSize };
}
