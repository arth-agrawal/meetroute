import { estimateTripFare, type FareRange } from "./tripBudget";

type TravelSelection = {
  primaryTravelMode?: string;
  selectedTravelMode?: string;
  travelComparison?: { modes: { mode: string; durationSec: number; source: string; distanceMeters?: number; fare?: FareRange }[] };
};

export function getTripOverride<T extends TravelSelection>(trip: T) {
  if (!trip.selectedTravelMode || trip.selectedTravelMode === trip.primaryTravelMode) return undefined;
  return trip.travelComparison?.modes.find(({ mode }) => mode === trip.selectedTravelMode);
}

export function getEffectiveTripFare(trip: TravelSelection & { totalDurationSec: number; distanceMeters?: number }) {
  const override = getTripOverride(trip);
  const mode = override?.mode ?? trip.primaryTravelMode;
  const option = trip.travelComparison?.modes.find((entry) => entry.mode === mode);
  return option?.fare ?? estimateTripFare({
    travelMode: mode ?? "", durationSeconds: override?.durationSec ?? trip.totalDurationSec,
    distanceMeters: option?.distanceMeters ?? (override ? undefined : trip.distanceMeters),
    provider: option?.source,
  });
}

export function summarizeTrips(minutes: number[]) {
  const longest = minutes.length ? Math.max(...minutes) : 0;
  return {
    longest,
    total: minutes.reduce((sum, duration) => sum + duration, 0),
    gap: minutes.length ? longest - Math.min(...minutes) : 0,
  };
}
