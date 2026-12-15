export type Preset =
  | "balanced"
  | "fastest"
  | "fairest"
  | "cheapest"
  | "metro_friendly"
  | "best_venue"
  | "least_hassle";

export type ParticipantRouteInput = {
  durationMinutes: number;
  distanceMeters: number;
  fareMinInr: number;
  fareMaxInr: number;
  walkingMinutes: number;
  transfers: number;
  usesTransit: boolean;
  dataSource: "live" | "estimated" | "mock" | "unavailable";
};

export type VenueScoreInput = {
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  openNow?: boolean;
  name: string;
};

export type ScoreBreakdown = {
  combinedTravelMinutes: number;
  maxIndividualTravelMinutes: number;
  timeImbalanceMinutes: number;
  combinedEstimatedFareMin: number;
  combinedEstimatedFareMax: number;
  totalWalkingMinutes: number;
  totalTransfers: number;
  venueRating?: number;
  venueReviewConfidence: number;
  priceLevelPenalty: number;
  openNowPenalty: number;
  missingDataPenalty: number;
  routeReliabilityPenalty: number;
  estimatedDataPenalty: number;
  travelScore: number;
  fairnessPenalty: number;
  hasslePenalty: number;
  venueQualityBonus: number;
  combinedCostInr: number;
};

const WEIGHTS: Record<
  Preset,
  {
    sumTime: number;
    fareMin: number;
    fareMax: number;
    maxTime: number;
    inequality: number;
    transfers: number;
    walking: number;
    venueQuality: number;
    openNow: number;
    missingData: number;
    estimatedData: number;
  }
> = {
  balanced: {
    sumTime: 0.35,
    fareMin: 0.08,
    fareMax: 0.07,
    maxTime: 0.25,
    inequality: 0.2,
    transfers: 0.03,
    walking: 0.02,
    venueQuality: 0.5,
    openNow: 5,
    missingData: 3,
    estimatedData: 2,
  },
  fastest: {
    sumTime: 0.55,
    fareMin: 0.03,
    fareMax: 0.02,
    maxTime: 0.3,
    inequality: 0.05,
    transfers: 0.03,
    walking: 0.02,
    venueQuality: 0.2,
    openNow: 2,
    missingData: 2,
    estimatedData: 1,
  },
  fairest: {
    sumTime: 0.15,
    fareMin: 0.05,
    fareMax: 0.05,
    maxTime: 0.2,
    inequality: 0.45,
    transfers: 0.05,
    walking: 0.05,
    venueQuality: 0.3,
    openNow: 3,
    missingData: 2,
    estimatedData: 1,
  },
  cheapest: {
    sumTime: 0.2,
    fareMin: 0.25,
    fareMax: 0.2,
    maxTime: 0.15,
    inequality: 0.1,
    transfers: 0.05,
    walking: 0.05,
    venueQuality: 0.2,
    openNow: 3,
    missingData: 1,
    estimatedData: 1,
  },
  metro_friendly: {
    sumTime: 0.25,
    fareMin: 0.05,
    fareMax: 0.05,
    maxTime: 0.2,
    inequality: 0.15,
    transfers: 0.05,
    walking: 0.05,
    venueQuality: 0.3,
    openNow: 3,
    missingData: 2,
    estimatedData: 1,
  },
  best_venue: {
    sumTime: 0.15,
    fareMin: 0.05,
    fareMax: 0.05,
    maxTime: 0.15,
    inequality: 0.1,
    transfers: 0.05,
    walking: 0.05,
    venueQuality: 1.2,
    openNow: 4,
    missingData: 1,
    estimatedData: 1,
  },
  least_hassle: {
    sumTime: 0.25,
    fareMin: 0.05,
    fareMax: 0.05,
    maxTime: 0.2,
    inequality: 0.1,
    transfers: 0.25,
    walking: 0.1,
    venueQuality: 0.3,
    openNow: 3,
    missingData: 2,
    estimatedData: 1,
  },
};

function priceLevelPenalty(priceLevel?: string): number {
  if (!priceLevel) return 0;
  if (priceLevel.includes("EXPENSIVE") || priceLevel.includes("VERY_EXPENSIVE"))
    return 8;
  if (priceLevel.includes("MODERATE")) return 2;
  return 0;
}

function reviewConfidence(count?: number): number {
  if (count == null) return 0;
  return Math.min(1, count / 500);
}

export function scorePlan(
  routes: ParticipantRouteInput[],
  venue: VenueScoreInput,
  preset: Preset,
): { planScore: number; breakdown: ScoreBreakdown } {
  const w = WEIGHTS[preset];
  const durations = routes.map((r) => r.durationMinutes);
  const combinedTravelMinutes = durations.reduce((a, b) => a + b, 0);
  const maxIndividualTravelMinutes = Math.max(...durations);
  const minIndividual = Math.min(...durations);
  const timeImbalanceMinutes = maxIndividualTravelMinutes - minIndividual;

  const combinedEstimatedFareMin = routes.reduce((a, r) => a + r.fareMinInr, 0);
  const combinedEstimatedFareMax = routes.reduce((a, r) => a + r.fareMaxInr, 0);
  const combinedCostInr = Math.round(
    (combinedEstimatedFareMin + combinedEstimatedFareMax) / 2,
  );

  const totalWalkingMinutes = routes.reduce((a, r) => a + r.walkingMinutes, 0);
  const totalTransfers = routes.reduce((a, r) => a + r.transfers, 0);

  const venueReviewConfidence = reviewConfidence(venue.userRatingCount);
  const pricePen = priceLevelPenalty(venue.priceLevel);
  const openNowPen =
    venue.openNow === false ? w.openNow : venue.openNow === undefined ? w.missingData : 0;

  let missingDataPenalty = 0;
  if (venue.rating == null) missingDataPenalty += w.missingData;
  if (venue.userRatingCount == null) missingDataPenalty += w.missingData * 0.5;
  if (venue.priceLevel == null) missingDataPenalty += w.missingData * 0.3;

  let routeReliabilityPenalty = 0;
  let estimatedDataPenalty = 0;
  for (const r of routes) {
    if (r.dataSource === "unavailable") routeReliabilityPenalty += 15;
    if (r.dataSource === "estimated" || r.dataSource === "mock") {
      estimatedDataPenalty += w.estimatedData;
    }
  }

  const metroBonus =
    preset === "metro_friendly" && routes.some((r) => r.usesTransit) ? -10 : 0;
  const noTransitPenalty =
    preset === "metro_friendly" && !routes.some((r) => r.usesTransit) ? 12 : 0;

  const travelScore =
    w.sumTime * combinedTravelMinutes +
    w.fareMin * combinedEstimatedFareMin * 0.05 +
    w.fareMax * combinedEstimatedFareMax * 0.05 +
    w.maxTime * maxIndividualTravelMinutes +
    w.inequality * timeImbalanceMinutes +
    w.transfers * totalTransfers * 4 +
    w.walking * totalWalkingMinutes +
    metroBonus +
    noTransitPenalty;

  const fairnessPenalty = timeImbalanceMinutes * w.inequality;
  const hasslePenalty = totalTransfers * 3 + totalWalkingMinutes * 0.5;
  const venueQualityBonus =
    (venue.rating ?? 3.5) * 10 * w.venueQuality * (0.5 + venueReviewConfidence * 0.5);

  const planScore =
    travelScore +
    fairnessPenalty +
    hasslePenalty +
    pricePen +
    openNowPen +
    missingDataPenalty +
    routeReliabilityPenalty +
    estimatedDataPenalty -
    venueQualityBonus;

  return {
    planScore,
    breakdown: {
      combinedTravelMinutes,
      maxIndividualTravelMinutes,
      timeImbalanceMinutes,
      combinedEstimatedFareMin,
      combinedEstimatedFareMax,
      totalWalkingMinutes,
      totalTransfers,
      venueRating: venue.rating,
      venueReviewConfidence,
      priceLevelPenalty: pricePen,
      openNowPenalty: openNowPen,
      missingDataPenalty,
      routeReliabilityPenalty,
      estimatedDataPenalty,
      travelScore,
      fairnessPenalty,
      hasslePenalty,
      venueQualityBonus,
      combinedCostInr,
    },
  };
}

/** Re-score cached route/venue data when preset changes (no API refetch). */
export function rescoreFromCached(
  routes: ParticipantRouteInput[],
  venue: VenueScoreInput,
  preset: Preset,
) {
  return scorePlan(routes, venue, preset);
}
