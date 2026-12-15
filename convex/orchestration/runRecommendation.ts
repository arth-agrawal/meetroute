import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  getConfig,
  MAX_CANDIDATE_VENUES,
  MAX_MATRIX_ELEMENTS,
  DEFAULT_SEARCH_RADIUS_METERS,
} from "../lib/config";
import { resolveSearchForCategory } from "../lib/categories";
import { scorePlan, Preset, ParticipantRouteInput } from "../lib/scoring/planScore";
import { rankMeetingVenues } from "../lib/scoring/groupTravelRank";
import { getPreferredMode, suggestTravelRoute } from "../lib/scoring/travelModes";
import { estimateTripFare, tripExclusion, type FareRange } from "../lib/scoring/tripBudget";
import { distanceKm, MAX_GROUP_SIZE, validateMeetupArea, validCoordinates } from "../lib/planningLimits";
import { getDemoRestaurants } from "../lib/bengaluruDemo";
import { toGeohash, departureTimeBucket } from "../lib/geohash";
import {
  discoverPlaces,
  pruneCandidates,
  getRoutedCandidateLimit,
} from "../providers/google/places";
import type { NormalizedPlace, NormalizedRoute } from "../providers/google/types";
import {
  computeRouteMatrix,
  ROUTE_MATRIX_MODES,
} from "../providers/google/routes";
import { computeDetailedRoute } from "../providers/google/directions";
import {
  computeOrsRouteMatrix,
  ORS_MATRIX_MODES,
} from "../providers/openrouteservice/matrix";
import { getMockPlaces } from "../providers/mock/venues";
import { computeRoadMatrix, ROAD_MODES } from "../providers/osrm/matrix";
import { buildHeuristicRoutes } from "../providers/mock/routes";
import { buildAllMobilityOptions } from "../providers/mobility";
import type { Id } from "../_generated/dataModel";
import type { TravelMode } from "../providers/google/types";

const ORS_UNAVAILABLE_HINT =
  "openrouteservice is unavailable. Set OPENROUTESERVICE_API_KEY in Convex env, or try the labeled sample dinner demo (mock routes).";

function pickTag(
  scored: Array<{
    venue: NormalizedPlace;
    breakdown: {
      combinedTravelMinutes: number;
      timeImbalanceMinutes: number;
      combinedEstimatedFareMin: number;
    };
  }>,
  item: (typeof scored)[0],
  index: number,
): "balanced" | "fastest" | "fairest" | "cheapest" | "best_venue" | "metro" {
  if (index === 0) return "balanced";
  const fastest = [...scored].sort(
    (a, b) =>
      a.breakdown.combinedTravelMinutes - b.breakdown.combinedTravelMinutes,
  )[0];
  const fairest = [...scored].sort(
    (a, b) =>
      a.breakdown.timeImbalanceMinutes - b.breakdown.timeImbalanceMinutes,
  )[0];
  const cheapest = [...scored].sort(
    (a, b) =>
      a.breakdown.combinedEstimatedFareMin -
      b.breakdown.combinedEstimatedFareMin,
  )[0];
  const bestVenue = [...scored].sort(
    (a, b) => (b.venue.rating ?? 0) - (a.venue.rating ?? 0),
  )[0];
  if (item.venue.providerPlaceId === fastest?.venue.providerPlaceId)
    return "fastest";
  if (item.venue.providerPlaceId === fairest?.venue.providerPlaceId)
    return "fairest";
  if (item.venue.providerPlaceId === cheapest?.venue.providerPlaceId)
    return "cheapest";
  if (item.venue.providerPlaceId === bestVenue?.venue.providerPlaceId)
    return "best_venue";
  return "metro";
}

function snapshotProvider(
  p: NormalizedPlace,
): "google" | "demo" | "openrouteservice" {
  if (p.provider === "demo") return "demo";
  if (p.provider === "openrouteservice") return "openrouteservice";
  return "google";
}

function routeFare(route: NormalizedRoute) {
  const range = estimateTripFare(route);
  return { fareMinInr: range?.min ?? 0, fareMaxInr: range?.max ?? 0 };
}

export const runRecommendation = internalAction({
  args: {
    planId: v.id("plans"),
    runId: v.id("recommendationRuns"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const config = getConfig();
    let providerCalls = 0;
    let routeMatrixElementCount = 0;
    let cacheHits = 0;

    const plan = await ctx.runQuery(internal.domain.plans.getPlanInternal, {
      planId: args.planId,
    });
    if (!plan) {
      await ctx.runMutation(internal.orchestration.internal.completeRun, {
        runId: args.runId,
        planId: args.planId,
        candidateCount: 0,
        providerCalls: 0,
        routeMatrixElementCount: 0,
        cacheHits: 0,
        error: "Plan not found",
      });
      return null;
    }

    const participants = await ctx.runQuery(
      internal.domain.participants.listWithOriginsInternal,
      { planId: args.planId },
    );
    const withOrigin = participants.filter((p) => p.origin);
    if (withOrigin.length < 2) {
      await ctx.runMutation(internal.orchestration.internal.completeRun, {
        runId: args.runId,
        planId: args.planId,
        candidateCount: 0,
        providerCalls: 0,
        routeMatrixElementCount: 0,
        cacheHits: 0,
        error: "Need at least 2 participants with locations",
      });
      return null;
    }

    await ctx.runMutation(
      internal.orchestration.internal.clearRecommendationsForPlan,
      { planId: args.planId },
    );

    const preset = plan.groupSettings.preset as Preset;
    const centerLat =
      withOrigin.reduce((s, p) => s + p.origin!.lat, 0) / withOrigin.length;
    const centerLng =
      withOrigin.reduce((s, p) => s + p.origin!.lng, 0) / withOrigin.length;
    const radius = plan.searchRadiusMeters ?? DEFAULT_SEARCH_RADIUS_METERS;

    const useDinnerDemo = plan.demoProfile === "dinner_minmax";
    const useMinMax = plan.rankingMode === "minmax" || useDinnerDemo;
    const useOrs = config.routingProvider === "openrouteservice" && Boolean(config.openRouteServiceApiKey);
    const forceMock =
      plan.forceMockRoutes === true ||
      config.useMockProviderData ||
      config.routingProvider === "mock";

    let places: NormalizedPlace[] = [];
    let dataSource: "live" | "mock" | "estimated" = "live";
    let routeProviderLabel = "Google Routes";
    try {
      const arrivalRfc3339 = new Date(plan.scheduledAt).toISOString();
      if (participants.length > MAX_GROUP_SIZE) throw new Error(`Use up to ${MAX_GROUP_SIZE} people.`);
      validateMeetupArea(withOrigin.map(({ origin }) => origin), forceMock);
      // —— Venue discovery ——
      if (forceMock && (useDinnerDemo || (useMinMax && plan.activityCategory === "restaurant"))) {
        places = getDemoRestaurants();
        dataSource = "mock";
        routeProviderLabel = "MOCK heuristic";
      } else if (forceMock) {
        dataSource = "mock";
        places = getMockPlaces(plan.activityCategory ?? plan.activityType);
        routeProviderLabel = "MOCK heuristic";
      } else if (config.googleMapsServerKey) {
        const search = resolveSearchForCategory(
          (plan.activityCategory ??
            "restaurant") as import("../lib/categories").ActivityCategory,
          plan.activityQuery,
        );
        providerCalls += 1;
        places = await discoverPlaces(config.googleMapsServerKey, {
          centerLat,
          centerLng,
          radiusMeters: radius,
          includedTypes: search.includedTypes,
          textQuery: search.textQuery,
          minRating: plan.minVenueRating,
          openNow: plan.openNowOnly,
          maxResultCount: MAX_CANDIDATE_VENUES,
        });
        dataSource = "live";
        routeProviderLabel = "Google Routes";
      } else {
        throw new Error(
          "Live place search needs a Google Places server key. The sample demo is available.",
        );
      }

      const searchCenter = { lat: centerLat, lng: centerLng };
      places = places.filter((place) => validCoordinates(place) &&
        (forceMock || distanceKm(searchCenter, place) <= radius / 1000));
      if (places.length === 0) {
        throw new Error(
          "No venues found for this search. Try a wider radius or different category.",
        );
      }

      const originCoords = withOrigin.map((p) => ({
        lat: p.origin!.lat,
        lng: p.origin!.lng,
      }));

      const routedCandidateLimit = useDinnerDemo && forceMock
        ? places.length
        : getRoutedCandidateLimit(withOrigin.length);
      const shortlistedPlaces = pruneCandidates(
        originCoords,
        places,
        routedCandidateLimit,
      );

      console.log(
        `[routes] Routing ${withOrigin.length} participants against ${shortlistedPlaces.length} shortlisted venues (from ${places.length} candidates) via ${routeProviderLabel}`,
      );

      const snapshotIds = await ctx.runMutation(
        internal.orchestration.internal.insertVenueSnapshots,
        {
          planId: args.planId,
          venues: shortlistedPlaces.map((p) => ({
            provider: snapshotProvider(p),
            providerPlaceId: p.providerPlaceId,
            name: p.name,
            formattedAddress: p.formattedAddress,
            lat: p.lat,
            lng: p.lng,
            primaryType: p.primaryType,
            types: p.types,
            rating: p.rating,
            userRatingCount: p.userRatingCount,
            priceLevel: p.priceLevel,
            priceRangeInr: p.priceRangeInr,
            openNow: p.openNow,
            websiteUri: p.websiteUri,
            googleMapsUri: p.googleMapsUri,
            photoReference: p.photoReference,
            sourceFetchedAt: p.sourceFetchedAt,
          })),
        },
      );
      const snapshotByPlace = new Map(
        snapshotIds.map((s) => [s.providerPlaceId, s.venueSnapshotId]),
      );

      const origins = withOrigin.map((p) => ({
        lat: p.origin!.lat,
        lng: p.origin!.lng,
        key: p._id,
      }));
      const destinations = shortlistedPlaces.map((p) => ({
        lat: p.lat,
        lng: p.lng,
        key: p.providerPlaceId,
      }));

      const timeBucket = departureTimeBucket(plan.scheduledAt);
      const allRoutes: NormalizedRoute[] = [];
      let usedHeuristic = false;

      const matrixElements = origins.length * destinations.length;
      if (matrixElements > MAX_MATRIX_ELEMENTS) {
        throw new Error(
          `Route matrix too large (${matrixElements} elements). Reduce participants or candidates.`,
        );
      }

      // —— Route matrix ——
      let matrixError: unknown;
      if (dataSource === "mock") {
        allRoutes.push(
          ...buildHeuristicRoutes(origins, destinations, ROUTE_MATRIX_MODES),
        );
        usedHeuristic = true;
      } else {
        for (const mode of useOrs ? ORS_MATRIX_MODES : []) {
          try {
            providerCalls += 1;
            const result = await computeOrsRouteMatrix(
              config.openRouteServiceApiKey,
              { origins, destinations, travelMode: mode },
            );
            routeMatrixElementCount += result.elementCount;
            allRoutes.push(...result.routes);
          } catch (orsErr) {
            const detail = orsErr instanceof Error ? orsErr.message : "ORS request failed";
            matrixError ??= new Error(`${ORS_UNAVAILABLE_HINT} (${detail})`);
          }
        }
        const googleModes = ROUTE_MATRIX_MODES.filter((mode) => !allRoutes.some((route) => route.travelMode === mode));
        let googleDenied = false;
        for (const mode of googleModes) {
          if (googleDenied) break;
          const routeMap = new Map<string, NormalizedRoute>();

          for (const o of origins) {
            for (const d of destinations) {
              const geohash = toGeohash(o.lat, o.lng);
              const cached = await ctx.runQuery(
                internal.orchestration.internal.getRouteCacheEntry,
                {
                  originGeohash: geohash,
                  destinationPlaceId: d.key,
                  travelMode: mode,
                  timeBucket,
                },
              );
              if (cached && cached.condition !== "ROUTE_NOT_FOUND") {
                cacheHits++;
                routeMap.set(`${o.key}:${d.key}`, {
                  provider: "google",
                  originKey: o.key,
                  destinationKey: d.key,
                  travelMode: mode,
                  durationSeconds: cached.durationSeconds,
                  distanceMeters: cached.distanceMeters,
                  staticDurationSeconds: cached.staticDurationSeconds,
                  transitFareInr: cached.transitFareInr,
                  condition: cached.condition,
                  sourceFetchedAt: cached.sourceFetchedAt,
                });
              }
            }
          }

          const needFetch =
            origins.length * destinations.length - routeMap.size > 0;
          if (needFetch) {
            providerCalls += 1;
            try {
              const result = await computeRouteMatrix(
                config.googleMapsServerKey,
                {
                  origins,
                  destinations,
                  travelMode: mode,
                  arrivalTime:
                    mode === "TRANSIT" ? arrivalRfc3339 : undefined,
                  departureTime:
                    mode === "DRIVE" && plan.scheduledAt > Date.now() ? arrivalRfc3339 : undefined,
                },
              );
              routeMatrixElementCount += result.elementCount;
              for (const r of result.routes) {
                routeMap.set(`${r.originKey}:${r.destinationKey}`, r);
                const origin = origins.find((o) => o.key === r.originKey);
                if (origin) {
                  await ctx.runMutation(
                    internal.orchestration.internal.upsertRouteCache,
                    {
                      originGeohash: toGeohash(origin.lat, origin.lng),
                      destinationPlaceId: r.destinationKey,
                      travelMode: mode,
                      timeBucket,
                      durationSeconds: r.durationSeconds,
                      distanceMeters: r.distanceMeters,
                      staticDurationSeconds: r.staticDurationSeconds,
                      transitFareInr: r.transitFareInr,
                      condition: r.condition,
                      sourceFetchedAt: r.sourceFetchedAt,
                    },
                  );
                }
              }
            } catch (routeErr) {
              matrixError ??= routeErr;
              googleDenied = routeErr instanceof Error && routeErr.message.startsWith("Google Routes API error 403");
              if (config.allowHeuristicRouteFallback && !config.osrmRoutingBaseUrl) {
                usedHeuristic = true;
                for (const r of buildHeuristicRoutes(origins, destinations, [mode])) {
                  const key = `${r.originKey}:${r.destinationKey}`;
                  if (!routeMap.has(key)) routeMap.set(key, r);
                }
              }
            }
          }

          for (const r of routeMap.values()) {
            allRoutes.push(r);
          }
        }

        for (const mode of config.osrmRoutingBaseUrl ? ROAD_MODES : []) {
          if (allRoutes.some((route) => route.travelMode === mode)) continue;
          try {
            const slot = await ctx.runMutation(internal.orchestration.internal.reserveRoadRequest, {});
            if (slot === null) throw new Error("Road routing is busy. Try again shortly.");
            const delay = slot - Date.now();
            if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
            providerCalls += 1;
            const routes = await computeRoadMatrix(config.osrmRoutingBaseUrl, { origins, destinations, travelMode: mode });
            routeMatrixElementCount += matrixElements;
            allRoutes.push(...routes);
          } catch (error) {
            matrixError = error;
          }
        }
        if (allRoutes.some((route) => route.provider === "osrm" || route.provider === "openrouteservice")) {
          dataSource = "estimated";
          routeProviderLabel = allRoutes.some((route) => route.provider === "osrm") ? "OpenStreetMap" : "openrouteservice";
        }
      }
      if (allRoutes.length === 0 && matrixError) throw matrixError;

      const routesByTrip = new Map<string, NormalizedRoute[]>();
      for (const route of allRoutes) {
        const key = `${route.originKey}:${route.destinationKey}`;
        const matching = routesByTrip.get(key) ?? [];
        matching.push(route);
        routesByTrip.set(key, matching);
      }

      type BuiltParticipantRoute = {
        participantId: Id<"participants">;
        routeInput: ParticipantRouteInput;
        primaryRoute: NormalizedRoute | null;
        travelComparison: {
          preferredMode?: TravelMode;
          allowedModes?: string[];
          maxBudgetInr?: number;
          maxMinutes?: number;
          modes: { mode: TravelMode; durationSec: number; source: NormalizedRoute["provider"];
            distanceMeters: number; fare?: FareRange; excluded?: string }[];
        };
        mobilityPayload: ReturnType<typeof buildAllMobilityOptions>;
        unavailable: boolean;
        unavailableReason?: string;
      };

      function buildParticipantRoutes(venue: NormalizedPlace): BuiltParticipantRoute[] {
        return withOrigin.map((p) => {
          const preferTransit = p.travelConstraints?.preferMetro ?? preset === "metro_friendly";
          const preferredMode = getPreferredMode(p.travelConstraints?.preferredModes) ??
            (preferTransit ? "TRANSIT" : undefined);
          const options = routesByTrip.get(`${p._id}:${venue.providerPlaceId}`) ?? [];
          const modes = options.map((route) => {
            const fare = estimateTripFare(route);
            return {
              mode: route.travelMode,
              durationSec: route.durationSeconds,
              source: route.provider,
              distanceMeters: route.distanceMeters,
              fare,
              excluded: tripExclusion(route.travelMode, route.durationSeconds, fare, p.travelConstraints),
            };
          });
          const primaryRoute = suggestTravelRoute(
            options.filter((_, index) => !modes[index].excluded), preferredMode, p.travelConstraints?.maxWalkingMinutes,
          );
          const travelComparison = {
            preferredMode,
            allowedModes: p.travelConstraints?.allowedModes,
            maxBudgetInr: p.travelConstraints?.maxBudgetInr,
            maxMinutes: p.travelConstraints?.maxMinutes,
            modes,
          };

          if (!primaryRoute) {
            return {
              participantId: p._id,
              routeInput: {
                durationMinutes: 999,
                distanceMeters: 0,
                fareMinInr: 0,
                fareMaxInr: 0,
                walkingMinutes: 0,
                transfers: 0,
                usesTransit: false,
                dataSource: "unavailable" as const,
              },
              primaryRoute: null,
              travelComparison,
              mobilityPayload: [],
              unavailable: true,
              unavailableReason: "No route available in any travel mode",
            };
          }

          const isHeuristic = primaryRoute.condition === "HEURISTIC_FALLBACK";
          const estimated = primaryRoute.provider !== "google";
          const routeDataSource: ParticipantRouteInput["dataSource"] =
            dataSource === "mock" || isHeuristic
              ? "mock"
              : estimated
                ? "estimated"
                : "live";

          const fare = routeFare(primaryRoute);

          const mobilityCtx = {
            origin: { lat: p.origin!.lat, lng: p.origin!.lng },
            destination: { lat: venue.lat, lng: venue.lng },
            originLabel: p.origin!.label,
            destinationLabel: venue.name,
            durationSeconds: primaryRoute.durationSeconds,
            distanceMeters: primaryRoute.distanceMeters,
            travelMode: primaryRoute.travelMode as "DRIVE" | "TRANSIT" | "WALK",
          };
          const mobilityPayload = useDinnerDemo
            ? []
            : buildAllMobilityOptions(config, mobilityCtx);

          return {
            participantId: p._id,
            routeInput: {
              durationMinutes: Math.round(primaryRoute.durationSeconds / 60),
              distanceMeters: primaryRoute.distanceMeters,
              fareMinInr: fare.fareMinInr,
              fareMaxInr: fare.fareMaxInr,
              walkingMinutes:
                primaryRoute.travelMode === "WALK"
                  ? Math.round(primaryRoute.durationSeconds / 60)
                  : 0,
              transfers: primaryRoute.travelMode === "TRANSIT" ? 1 : 0,
              usesTransit: primaryRoute.travelMode === "TRANSIT",
              dataSource: routeDataSource,
            },
            primaryRoute,
            travelComparison,
            mobilityPayload,
            unavailable: false,
          };
        });
      }

      async function enrichWithGeometry(
        venue: NormalizedPlace,
        routes: BuiltParticipantRoute[],
      ): Promise<BuiltParticipantRoute[]> {
        const out: BuiltParticipantRoute[] = [];
        for (const r of routes) {
          if (!r.primaryRoute || r.unavailable) {
            out.push(r);
            continue;
          }
          const origin = withOrigin.find((p) => p._id === r.participantId);
          if (!origin?.origin) {
            out.push(r);
            continue;
          }

          let polyline = r.primaryRoute.encodedPolyline;
          let transitLegs = r.primaryRoute.transitLegs;
          let transfers = r.primaryRoute.transfers;

          if (
            !forceMock &&
            config.googleMapsServerKey &&
            r.primaryRoute.provider === "google"
          ) {
            try {
              providerCalls += 1;
              const detailed = await computeDetailedRoute(
                config.googleMapsServerKey,
                {
                  origin: {
                    lat: origin.origin.lat,
                    lng: origin.origin.lng,
                    key: origin._id,
                  },
                  destination: {
                    lat: venue.lat,
                    lng: venue.lng,
                    key: venue.providerPlaceId,
                  },
                  travelMode: r.primaryRoute.travelMode,
                  arrivalTime:
                    r.primaryRoute.travelMode === "TRANSIT"
                      ? arrivalRfc3339
                      : undefined,
                },
              );
              if (detailed) {
                polyline = detailed.encodedPolyline ?? polyline;
                transitLegs = detailed.transitLegs ?? transitLegs;
                transfers = detailed.transfers ?? transfers;
                r.primaryRoute = {
                  ...r.primaryRoute,
                  encodedPolyline: polyline,
                };
              }
            } catch (geoErr) {
              console.warn(
                "[routes] geometry fetch failed, using straight-line fallback",
                geoErr instanceof Error ? geoErr.message : geoErr,
              );
            }
          }

          if (transitLegs) {
            r.primaryRoute = {
              ...r.primaryRoute,
              transitLegs,
              transfers,
            };
            // Replace legs shown to UI with walk/bus/metro when available
            if (transitLegs.length > 0) {
              // keep routeInput; legs attached at insert time from transitLegs
            }
          }
          out.push(r);
        }
        return out;
      }

      // —— Rank & persist ——
      if (useMinMax) {
        const candidates = shortlistedPlaces.map((venue) => {
          const participantRoutes = buildParticipantRoutes(venue);
          return {
            venue,
            participantRoutes,
            routes: participantRoutes.map((r) => ({
              participantId: r.participantId,
              durationMinutes: r.routeInput.durationMinutes,
              unavailable: r.unavailable,
            })),
          };
        });

        const { ranked, excludedUnavailable } = rankMeetingVenues(
          candidates.map((c) => ({ venue: c.venue, routes: c.routes })),
          6,
        );

        console.log(
          `[routes] dinner_minmax: ranked ${ranked.length}, excluded ${excludedUnavailable} (missing routes)`,
        );

        if (ranked.length === 0) {
          throw new Error(
            "No venues fit everyone’s travel choices and limits. Try more modes, a higher budget, or a longer trip limit.",
          );
        }

        let rank = 1;
        for (const item of ranked) {
          const built = candidates.find(
            (c) => c.venue.providerPlaceId === item.venue.providerPlaceId,
          )!;
          const enriched = await enrichWithGeometry(
            item.venue,
            built.participantRoutes,
          );
          const { breakdown } = scorePlan(
            enriched.map((r) => r.routeInput),
            {
              rating: item.venue.rating,
              userRatingCount: item.venue.userRatingCount,
              priceLevel: item.venue.priceLevel,
              openNow: item.venue.openNow,
              name: item.venue.name,
            },
            "fairest",
          );

          breakdown.maxIndividualTravelMinutes =
            item.maxIndividualTravelMinutes;
          breakdown.combinedTravelMinutes = item.combinedTravelMinutes;
          breakdown.timeImbalanceMinutes = item.travelGapMinutes;

          const sourceLabel =
            dataSource === "mock"
              ? "MOCK"
                : dataSource === "live" && !usedHeuristic
                ? "LIVE · Google"
                : `ESTIMATED · ${routeProviderLabel}`;
          const explanationShort =
            rank === 1
              ? "Recommended for short trips, a smaller commute gap, and less extra travel over each person's fastest option."
              : `${item.maxIndividualTravelMinutes} min longest trip · ${item.combinedTravelMinutes} min total · ${item.travelGapMinutes} min commute gap.`;

          await ctx.runMutation(
            internal.orchestration.internal.insertRecommendation,
            {
              planId: args.planId,
              runId: args.runId,
              venueSnapshotId: snapshotByPlace.get(item.venue.providerPlaceId),
              venueName: item.venue.name,
              formattedAddress: item.venue.formattedAddress,
              neighbourhood: item.venue.formattedAddress?.split(",")[0],
              planScore: item.rankingScore,
              scoreBreakdown: breakdown,
              explanationShort: `[${sourceLabel}] ${explanationShort}`,
              diversityTag: rank === 1 ? "fairest" : "balanced",
              rank,
              venueRating: item.venue.rating,
              userRatingCount: item.venue.userRatingCount,
              priceLevel: item.venue.priceLevel,
              openNow: item.venue.openNow,
              googleMapsUri: item.venue.googleMapsUri,
              photoReference: item.venue.photoReference,
              primaryType: item.venue.primaryType,
              sourceFetchedAt: item.venue.sourceFetchedAt,
              dataSource:
                dataSource === "live" && !usedHeuristic
                  ? "live"
                  : dataSource === "mock"
                    ? "mock"
                    : "estimated",
              routes: enriched
                .filter((r) => r.primaryRoute != null)
                .map((r) => {
                  const pr = r.primaryRoute!;
                  const fare = routeFare(pr);
                  const label =
                    pr.provider === "google"
                      ? `Google ${pr.travelMode}`
                      : pr.provider === "mock"
                        ? `MOCK estimate · ${pr.travelMode}`
                        : `Route estimate · ${pr.provider === "osrm" ? "OpenStreetMap" : "openrouteservice"}`;
                  const legs =
                    pr.transitLegs && pr.transitLegs.length > 0
                      ? pr.transitLegs.map((leg) => ({
                          mode: leg.mode,
                          description: leg.description,
                          durationSec: leg.durationSeconds,
                          costEstimateInr: undefined as number | undefined,
                        }))
                      : [
                          {
                            mode: pr.travelMode.toLowerCase(),
                            description: label,
                            durationSec: pr.durationSeconds,
                            costEstimateInr: Math.round(
                              (fare.fareMinInr + fare.fareMaxInr) / 2,
                            ),
                          },
                        ];
                  return {
                    participantId: r.participantId,
                    legs,
                    totalDurationSec: pr.durationSeconds,
                    totalCostEstimateInr: Math.round(
                      (fare.fareMinInr + fare.fareMaxInr) / 2,
                    ),
                    totalCostEstimateMinInr: fare.fareMinInr,
                    totalCostEstimateMaxInr: fare.fareMaxInr,
                    distanceMeters: pr.distanceMeters,
                    walkingSec:
                      pr.travelMode === "WALK"
                        ? pr.durationSeconds
                        : (pr.transitLegs
                            ?.filter((l) => l.mode === "walk")
                            .reduce((s, l) => s + l.durationSeconds, 0) ?? 0),
                    waitingSec: 0,
                    transfers: pr.transfers ?? 0,
                    confidence:
                      pr.provider === "google"
                        ? ("live" as const)
                        : ("estimated" as const),
                    summaryLabel: label,
                    primaryTravelMode: pr.travelMode,
                    travelComparison: r.travelComparison,
                    mobilityOptions: r.mobilityPayload,
                    dataSource:
                      pr.provider === "google"
                        ? ("live" as const)
                        : pr.provider === "mock"
                          ? ("mock" as const)
                          : ("estimated" as const),
                    sourceFetchedAt: pr.sourceFetchedAt,
                    encodedPolyline: pr.encodedPolyline,
                    routeUnavailable: false,
                  };
                }),
            },
          );
          rank++;
        }
      } else {
        type ScoredVenue = {
          venue: NormalizedPlace;
          planScore: number;
          breakdown: ReturnType<typeof scorePlan>["breakdown"];
          participantRoutes: Array<BuiltParticipantRoute & { primaryRoute: NormalizedRoute }>;
        };

        const scored: ScoredVenue[] = [];

        for (const venue of shortlistedPlaces) {
          const participantRoutes = buildParticipantRoutes(venue);
          if (participantRoutes.some((route) => route.unavailable)) continue;
          const { planScore, breakdown } = scorePlan(
            participantRoutes.map((r) => r.routeInput),
            {
              rating: venue.rating,
              userRatingCount: venue.userRatingCount,
              priceLevel: venue.priceLevel,
              openNow: venue.openNow,
              name: venue.name,
            },
            preset,
          );

          scored.push({
            venue,
            planScore,
            breakdown,
            participantRoutes: participantRoutes.filter(
              (r): r is typeof r & { primaryRoute: NormalizedRoute } =>
                r.primaryRoute != null,
            ),
          });
        }

        scored.sort((a, b) => a.planScore - b.planScore);
        const top = scored.slice(0, 6);
        if (!top.length) throw new Error("No venues fit everyone’s travel choices and limits.");
        let rank = 1;

        for (const item of top) {
          const sourceLabel =
            dataSource === "mock"
              ? "MOCK"
              : usedHeuristic
                ? "ESTIMATED"
                : "LIVE";
          const explanationShort =
            rank === 1
              ? `[${sourceLabel}] Best ${preset.replace("_", " ")}: combined ${item.breakdown.combinedTravelMinutes} min, longest ${item.breakdown.maxIndividualTravelMinutes} min, imbalance ${item.breakdown.timeImbalanceMinutes} min.`
              : `${item.venue.name}: ${item.breakdown.combinedTravelMinutes} min combined · ₹${item.breakdown.combinedEstimatedFareMin}–${item.breakdown.combinedEstimatedFareMax} est.`;

          await ctx.runMutation(
            internal.orchestration.internal.insertRecommendation,
            {
              planId: args.planId,
              runId: args.runId,
              venueSnapshotId: snapshotByPlace.get(item.venue.providerPlaceId),
              venueName: item.venue.name,
              formattedAddress: item.venue.formattedAddress,
              neighbourhood: item.venue.formattedAddress?.split(",")[0],
              planScore: item.planScore,
              scoreBreakdown: item.breakdown,
              explanationShort,
              diversityTag: pickTag(scored, item, rank - 1),
              rank,
              venueRating: item.venue.rating,
              userRatingCount: item.venue.userRatingCount,
              priceLevel: item.venue.priceLevel,
              openNow: item.venue.openNow,
              googleMapsUri: item.venue.googleMapsUri,
              photoReference: item.venue.photoReference,
              primaryType: item.venue.primaryType,
              sourceFetchedAt: item.venue.sourceFetchedAt,
              dataSource: dataSource === "live" && usedHeuristic ? "estimated" : dataSource,
              routes: item.participantRoutes.map((r) => {
                const pr = r.primaryRoute;
                const fare = routeFare(pr);
                const isLive =
                  !forceMock &&
                  pr.condition !== "HEURISTIC_FALLBACK" &&
                  pr.provider === "google";
                return {
                  participantId: r.participantId,
                  legs: [
                    {
                      mode: pr.travelMode.toLowerCase(),
                      description: isLive
                        ? `Live Google ${pr.travelMode} route`
                        : `Estimated ${pr.travelMode} route`,
                      durationSec: pr.durationSeconds,
                      costEstimateInr: Math.round(
                        (fare.fareMinInr + fare.fareMaxInr) / 2,
                      ),
                    },
                  ],
                  totalDurationSec: pr.durationSeconds,
                  totalCostEstimateInr: Math.round(
                    (fare.fareMinInr + fare.fareMaxInr) / 2,
                  ),
                  totalCostEstimateMinInr: fare.fareMinInr,
                  totalCostEstimateMaxInr: fare.fareMaxInr,
                  distanceMeters: pr.distanceMeters,
                  walkingSec:
                    pr.travelMode === "WALK" ? pr.durationSeconds : 0,
                  waitingSec: 0,
                  transfers: pr.travelMode === "TRANSIT" ? 1 : 0,
                  confidence: isLive
                    ? ("live" as const)
                    : ("estimated" as const),
                  summaryLabel: isLive
                    ? `Live Google ${pr.travelMode}`
                    : `Estimated ${pr.travelMode}`,
                  primaryTravelMode: pr.travelMode,
                  travelComparison: r.travelComparison,
                  mobilityOptions: r.mobilityPayload,
                  dataSource: isLive
                    ? ("live" as const)
                    : ("estimated" as const),
                  sourceFetchedAt: pr.sourceFetchedAt,
                };
              }),
            },
          );
          rank++;
        }
      }

      await ctx.runMutation(internal.orchestration.internal.completeRun, {
        runId: args.runId,
        planId: args.planId,
        candidateCount: shortlistedPlaces.length,
        providerCalls,
        routeMatrixElementCount,
        cacheHits,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Recommendation failed";
      await ctx.runMutation(internal.orchestration.internal.completeRun, {
        runId: args.runId,
        planId: args.planId,
        candidateCount: 0,
        providerCalls,
        routeMatrixElementCount,
        cacheHits,
        error: message,
      });
    }

    return null;
  },
});
