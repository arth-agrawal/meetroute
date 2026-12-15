/**
 * Fallback fare estimates only — NOT live provider fares.
 * Uses Google Routes distance/duration when available.
 */

export type FareEstimateInput = {
  distanceMeters: number;
  durationSeconds: number;
  mode: "bike_taxi" | "auto" | "cab";
};

export type FareEstimate = {
  fareMinInr: number;
  fareMaxInr: number;
  fareType: "estimated";
  note: string;
};

/** Centralized fallback constants — documented estimates only. */
export const FARE_FORMULAS = {
  bike_taxi: {
    baseInr: 35,
    perKmInr: 16,
    perMinInr: 1.2,
    note: "Estimated bike taxi fare. Confirm final price in the app.",
  },
  auto: {
    baseInr: 45,
    perKmInr: 18,
    perMinInr: 1.5,
    note: "Estimated auto fare. Confirm final price in the app.",
  },
  cab: {
    baseInr: 80,
    perKmInr: 22,
    perMinInr: 2,
    note: "Estimated cab fare. Confirm final price in the app.",
  },
} as const;

export function estimateFare(input: FareEstimateInput): FareEstimate {
  const km = input.distanceMeters / 1000;
  const min = input.durationSeconds / 60;
  const f = FARE_FORMULAS[input.mode];
  const mid = f.baseInr + km * f.perKmInr + min * f.perMinInr;
  const spread = Math.max(15, mid * 0.15);
  return {
    fareMinInr: Math.round(mid - spread),
    fareMaxInr: Math.round(mid + spread),
    fareType: "estimated",
    note: f.note,
  };
}

export function estimateFareMidpoint(input: FareEstimateInput): number {
  const { fareMinInr, fareMaxInr } = estimateFare(input);
  return Math.round((fareMinInr + fareMaxInr) / 2);
}
