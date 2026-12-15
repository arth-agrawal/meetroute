export type RankableRoute = {
  participantId: string;
  durationMinutes: number;
  unavailable?: boolean;
};

export type RankableVenue<T> = {
  venue: T;
  routes: RankableRoute[];
};

export type RankedVenue<T> = RankableVenue<T> & {
  maxIndividualTravelMinutes: number;
  combinedTravelMinutes: number;
  travelGapMinutes: number;
  maxExtraTravelMinutes: number;
  rankingScore: number;
};

const TRAVEL_GAP_WEIGHT = 0.75;
const EXTRA_TRAVEL_WEIGHT = 0.75;

/** Balance group travel with the extra time each person takes over their best available trip. */
export function rankMeetingVenues<T>(
  candidates: RankableVenue<T>[],
  limit = 4,
): { ranked: RankedVenue<T>[]; excludedUnavailable: number } {
  const routed = candidates.filter(({ routes }) =>
    routes.length > 0 && routes.every((route) => !route.unavailable),
  );
  const fastestByPerson = new Map<string, number>();
  for (const { routes } of routed) {
    for (const { participantId, durationMinutes } of routes) {
      const fastest = fastestByPerson.get(participantId) ?? durationMinutes;
      fastestByPerson.set(participantId, Math.min(fastest, durationMinutes));
    }
  }

  const eligible = routed.map((candidate): RankedVenue<T> => {
    const durations = candidate.routes.map((route) => route.durationMinutes);
    const maxIndividualTravelMinutes = Math.max(...durations);
    const combinedTravelMinutes = durations.reduce((total, duration) => total + duration, 0);
    const travelGapMinutes = maxIndividualTravelMinutes - Math.min(...durations);
    const averageTravelMinutes = combinedTravelMinutes / durations.length;
    const maxExtraTravelMinutes = Math.max(...candidate.routes.map(({ participantId, durationMinutes }) =>
      durationMinutes - (fastestByPerson.get(participantId) ?? durationMinutes),
    ));
    return {
      ...candidate,
      maxIndividualTravelMinutes,
      combinedTravelMinutes,
      travelGapMinutes,
      maxExtraTravelMinutes,
      rankingScore: maxIndividualTravelMinutes + averageTravelMinutes +
        TRAVEL_GAP_WEIGHT * travelGapMinutes + EXTRA_TRAVEL_WEIGHT * maxExtraTravelMinutes,
    };
  });

  eligible.sort((a, b) => a.rankingScore - b.rankingScore ||
    a.maxIndividualTravelMinutes - b.maxIndividualTravelMinutes ||
    a.combinedTravelMinutes - b.combinedTravelMinutes);

  // Prefer venues where nobody can get a faster trip without lengthening someone else's.
  const tradeOffs = eligible.filter((candidate) => {
    const times = new Map(candidate.routes.map((route) => [route.participantId, route.durationMinutes]));
    return !eligible.some((alternative) => {
      let improvesTrip = false;
      if (alternative.routes.length !== times.size) return false;
      for (const route of alternative.routes) {
        const current = times.get(route.participantId);
        if (current === undefined || route.durationMinutes > current) return false;
        if (route.durationMinutes < current) improvesTrip = true;
      }
      return improvesTrip;
    });
  });
  const recommendedIndex = eligible.indexOf(tradeOffs[0]);
  if (recommendedIndex > 0) {
    const [recommended] = eligible.splice(recommendedIndex, 1);
    eligible.unshift(recommended);
  }

  const excludedUnavailable = candidates.length - routed.length;
  const [recommended] = eligible;
  if (!recommended || limit <= 1 || eligible.length <= limit) {
    return { ranked: eligible.slice(0, limit), excludedUnavailable };
  }

  const rankedOptions = tradeOffs.length >= limit ? tradeOffs : eligible;
  // Spend the remaining slots on options that improve someone's best trip on the shortlist.
  const shown = new Set([recommended]);
  const fastestShown = new Map(recommended.routes.map((route) => [route.participantId, route.durationMinutes]));
  while (shown.size < limit) {
    let next: RankedVenue<T> | undefined;
    let bestImprovement = -1;
    for (const option of rankedOptions) {
      if (shown.has(option)) continue;
      const improvement = option.routes.reduce((saved, route) => {
        const best = fastestShown.get(route.participantId) ?? route.durationMinutes;
        return saved + Math.max(0, best - route.durationMinutes);
      }, 0);
      if (improvement > bestImprovement) {
        next = option;
        bestImprovement = improvement;
      }
    }
    if (!next) break;
    shown.add(next);
    for (const { participantId, durationMinutes } of next.routes) {
      const best = fastestShown.get(participantId) ?? durationMinutes;
      fastestShown.set(participantId, Math.min(best, durationMinutes));
    }
  }
  return { ranked: rankedOptions.filter((option) => shown.has(option)), excludedUnavailable };
}
