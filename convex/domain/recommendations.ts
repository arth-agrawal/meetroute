import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { canViewTripOrigin, requirePlan } from "../lib/auth";
import { getEffectiveTripFare, getTripOverride } from "../lib/scoring/selectedTrips";
import { travelComparisonValidator, venuePriceRangeValidator } from "../lib/validators";
import { meetupModeExclusion } from "../lib/planningLimits";

const mobilityOptionReturn = v.object({
  provider: v.string(),
  label: v.string(),
  mode: v.string(),
  durationMinutes: v.number(),
  distanceKm: v.number(),
  fareMinInr: v.optional(v.number()),
  fareMaxInr: v.optional(v.number()),
  fareType: v.string(),
  bookingUrl: v.optional(v.string()),
  bookingUrlType: v.optional(v.string()),
  sourceFetchedAt: v.number(),
  note: v.optional(v.string()),
  dataSource: v.string(),
});

const scoreBreakdownReturn = v.object({
  combinedTravelMinutes: v.number(),
  maxIndividualTravelMinutes: v.number(),
  timeImbalanceMinutes: v.number(),
  combinedEstimatedFareMin: v.number(),
  combinedEstimatedFareMax: v.number(),
  totalWalkingMinutes: v.number(),
  totalTransfers: v.number(),
  venueRating: v.optional(v.number()),
  venueReviewConfidence: v.number(),
  combinedCostInr: v.number(),
  estimatedDataPenalty: v.number(),
});

export const listByPlan = query({
  args: { planId: v.id("plans"), guestId: v.optional(v.string()) },
  returns: v.array(
    v.object({
      _id: v.id("recommendations"),
      venueName: v.string(),
      formattedAddress: v.optional(v.string()),
      neighbourhood: v.optional(v.string()),
      planScore: v.number(),
      scoreBreakdown: scoreBreakdownReturn,
      explanationShort: v.string(),
      diversityTag: v.string(),
      rank: v.number(),
      venueRating: v.optional(v.number()),
      userRatingCount: v.optional(v.number()),
      priceLevel: v.optional(v.string()),
      venuePriceRangeInr: v.optional(venuePriceRangeValidator),
      venueWebsiteUri: v.optional(v.string()),
      openNow: v.optional(v.boolean()),
      googleMapsUri: v.optional(v.string()),
      photoReference: v.optional(v.string()),
      primaryType: v.optional(v.string()),
      sourceFetchedAt: v.number(),
      dataSource: v.string(),
      venueLat: v.optional(v.number()),
      venueLng: v.optional(v.number()),
      routes: v.array(
        v.object({
          participantId: v.id("participants"),
          displayName: v.string(),
          originLabel: v.optional(v.string()),
          totalDurationSec: v.number(),
          totalCostEstimateInr: v.number(),
          totalCostEstimateMinInr: v.optional(v.number()),
          totalCostEstimateMaxInr: v.optional(v.number()),
          distanceMeters: v.optional(v.number()),
          transfers: v.number(),
          summaryLabel: v.string(),
          primaryTravelMode: v.optional(v.string()),
          selectedTravelMode: v.optional(v.string()),
          travelComparison: v.optional(travelComparisonValidator),
          confidence: v.string(),
          dataSource: v.optional(v.string()),
          sourceFetchedAt: v.optional(v.number()),
          legs: v.array(
            v.object({
              mode: v.string(),
              description: v.string(),
              durationSec: v.number(),
              costEstimateInr: v.optional(v.number()),
            }),
          ),
          mobilityOptions: v.optional(v.array(mobilityOptionReturn)),
          encodedPolyline: v.optional(v.string()),
          routeUnavailable: v.optional(v.boolean()),
          unavailableReason: v.optional(v.string()),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);

    const recs = await ctx.db
      .query("recommendations")
      .withIndex("by_plan_and_rank", (q) => q.eq("planId", args.planId))
      .collect();

    recs.sort((a, b) => a.rank - b.rank);

    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId))
      .collect();
    const viewer = args.guestId ? participants.find((p) => p.guestId === args.guestId) : undefined;
    const peopleById = new Map(participants.map((p) => [p._id, p]));

    const result = [];
    for (const rec of recs) {
      const routeOpts = await ctx.db
        .query("routeOptions")
        .withIndex("by_recommendation", (q) =>
          q.eq("recommendationId", rec._id),
        )
        .collect();

      let venueLat: number | undefined;
      let venueLng: number | undefined;
      let venuePriceRangeInr: { min: number; max?: number } | undefined;
      let venueWebsiteUri: string | undefined;
      if (rec.venueSnapshotId) {
        const snap = await ctx.db.get(rec.venueSnapshotId);
        if (snap) {
          venueLat = snap.lat;
          venueLng = snap.lng;
          venuePriceRangeInr = snap.priceRangeInr;
          venueWebsiteUri = snap.websiteUri;
        }
      }

      result.push({
        _id: rec._id,
        venueName: rec.venueName,
        formattedAddress: rec.formattedAddress,
        neighbourhood: rec.neighbourhood,
        planScore: rec.planScore,
        scoreBreakdown: {
          combinedTravelMinutes: rec.scoreBreakdown.combinedTravelMinutes,
          maxIndividualTravelMinutes: rec.scoreBreakdown.maxIndividualTravelMinutes,
          timeImbalanceMinutes: rec.scoreBreakdown.timeImbalanceMinutes,
          combinedEstimatedFareMin: rec.scoreBreakdown.combinedEstimatedFareMin,
          combinedEstimatedFareMax: rec.scoreBreakdown.combinedEstimatedFareMax,
          totalWalkingMinutes: rec.scoreBreakdown.totalWalkingMinutes,
          totalTransfers: rec.scoreBreakdown.totalTransfers,
          venueRating: rec.scoreBreakdown.venueRating,
          venueReviewConfidence: rec.scoreBreakdown.venueReviewConfidence,
          combinedCostInr: rec.scoreBreakdown.combinedCostInr,
          estimatedDataPenalty: rec.scoreBreakdown.estimatedDataPenalty,
        },
        explanationShort: rec.explanationShort,
        diversityTag: rec.diversityTag,
        rank: rec.rank,
        venueRating: rec.venueRating,
        userRatingCount: rec.userRatingCount,
        priceLevel: rec.priceLevel,
        venuePriceRangeInr,
        venueWebsiteUri,
        openNow: rec.openNow,
        googleMapsUri: rec.googleMapsUri,
        photoReference: rec.photoReference,
        primaryType: rec.primaryType,
        sourceFetchedAt: rec.sourceFetchedAt,
        dataSource: rec.dataSource,
        venueLat,
        venueLng,
        routes: routeOpts.map((r) => {
          const person = peopleById.get(r.participantId);
          const visible = canViewTripOrigin(plan, viewer, person);
          const comparison = r.travelComparison;
          return {
            participantId: r.participantId,
            displayName: person?.displayName ?? "Guest",
            originLabel: visible ? person?.originLabel ?? person?.origin?.label : undefined,
            totalDurationSec: r.totalDurationSec,
            totalCostEstimateInr: r.totalCostEstimateInr,
            totalCostEstimateMinInr: r.totalCostEstimateMinInr,
            totalCostEstimateMaxInr: r.totalCostEstimateMaxInr,
            distanceMeters: visible ? r.distanceMeters : undefined,
            transfers: r.transfers,
            summaryLabel: r.summaryLabel,
            primaryTravelMode: r.primaryTravelMode,
            selectedTravelMode: r.selectedTravelMode,
            travelComparison: visible || !comparison ? comparison : {
              ...comparison,
              modes: comparison.modes.map((mode) => ({ ...mode, distanceMeters: undefined })),
            },
            confidence: r.confidence,
            dataSource: r.dataSource,
            sourceFetchedAt: r.sourceFetchedAt,
            legs: visible ? r.legs : [],
            mobilityOptions: visible ? r.mobilityOptions : undefined,
            encodedPolyline: visible ? r.encodedPolyline : undefined,
            routeUnavailable: r.routeUnavailable,
            unavailableReason: r.unavailableReason,
          };
        }),
      });
    }

    return result;
  },
});

export const setTravelMode = mutation({
  args: {
    planId: v.id("plans"),
    recommendationId: v.id("recommendations"),
    participantId: v.id("participants"),
    guestId: v.string(),
    mode: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    if (plan.status !== "ready") throw new Error("This meetup is no longer editable.");
    const viewer = await ctx.db.query("participants").withIndex("by_plan_and_guest", (q) =>
      q.eq("planId", args.planId).eq("guestId", args.guestId),
    ).unique();
    if (!viewer || (!viewer.isCreator && viewer._id !== args.participantId)) {
      throw new Error("You can only change your own trip.");
    }
    const venue = await ctx.db.get(args.recommendationId);
    if (venue?.planId !== args.planId) throw new Error("This venue is no longer available.");
    const trips = await ctx.db.query("routeOptions").withIndex("by_recommendation", (q) =>
      q.eq("recommendationId", args.recommendationId),
    ).take(100);
    const trip = trips.find((route) => route.participantId === args.participantId);
    const option = trip?.travelComparison?.modes.find((option) => option.mode === args.mode);
    if (!trip || !option) throw new Error("There is no estimate for that travel mode.");
    const excluded = meetupModeExclusion(option.mode, option.durationSec) ?? option.excluded;
    if (excluded) {
      throw new Error(excluded);
    }
    await ctx.db.patch(trip._id, {
      selectedTravelMode: args.mode === trip.primaryTravelMode ? undefined : args.mode,
    });
    return null;
  },
});

export const getFinalPlan = query({
  args: { planId: v.id("plans"), guestId: v.optional(v.string()) },
  returns: v.union(
    v.object({
      venueName: v.string(),
      formattedAddress: v.optional(v.string()),
      neighbourhood: v.optional(v.string()),
      scheduledAt: v.number(),
      googleMapsUri: v.optional(v.string()),
      dataSource: v.optional(v.string()),
      venuePriceRangeInr: v.optional(venuePriceRangeValidator),
      primaryType: v.optional(v.string()),
      venueRating: v.optional(v.number()),
      venueWebsiteUri: v.optional(v.string()),
      routes: v.array(
        v.object({
          displayName: v.string(),
          totalDurationSec: v.number(),
          totalCostEstimateInr: v.optional(v.number()),
          fare: v.optional(v.object({ min: v.number(), max: v.number() })),
          summaryLabel: v.string(),
          primaryTravelMode: v.optional(v.string()),
          selectedTravelMode: v.optional(v.string()),
          travelComparison: v.optional(travelComparisonValidator),
          dataSource: v.optional(v.string()),
          legs: v.array(
            v.object({
              mode: v.string(),
              description: v.string(),
              durationSec: v.number(),
            }),
          ),
          mobilityOptions: v.optional(v.array(mobilityOptionReturn)),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    if (!plan.selectedRecommendationId) return null;

    const rec = await ctx.db.get(plan.selectedRecommendationId);
    if (!rec) return null;
    const snapshot = rec.venueSnapshotId ? await ctx.db.get(rec.venueSnapshotId) : null;

    const routeOpts = await ctx.db
      .query("routeOptions")
      .withIndex("by_recommendation", (q) =>
        q.eq("recommendationId", rec._id),
      )
      .collect();

    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId))
      .collect();
    const viewer = args.guestId ? participants.find((p) => p.guestId === args.guestId) : undefined;
    const peopleById = new Map(participants.map((p) => [p._id, p]));

    return {
      venueName: rec.venueName,
      formattedAddress: rec.formattedAddress,
      neighbourhood: rec.neighbourhood,
      scheduledAt: plan.scheduledAt,
      googleMapsUri: rec.googleMapsUri,
      dataSource: rec.dataSource,
      venuePriceRangeInr: snapshot?.priceRangeInr,
      primaryType: rec.primaryType,
      venueRating: rec.venueRating,
      venueWebsiteUri: snapshot?.websiteUri,
      routes: routeOpts.map((r) => {
        const override = getTripOverride(r);
        const person = peopleById.get(r.participantId);
        const visible = canViewTripOrigin(plan, viewer, person);
        return {
          displayName: person?.displayName ?? "Guest",
          totalDurationSec: override?.durationSec ?? r.totalDurationSec,
          totalCostEstimateInr: override ? undefined : r.totalCostEstimateInr,
          fare: getEffectiveTripFare(r),
          summaryLabel: override ? "Selected route · estimate" : r.summaryLabel,
          primaryTravelMode: r.primaryTravelMode,
          selectedTravelMode: r.selectedTravelMode,
          travelComparison: visible ? r.travelComparison : undefined,
          dataSource: override ? (override.source === "mock" ? "mock" : "estimated") : r.dataSource,
          legs: override || !visible ? [] : r.legs.map((l) => ({
            mode: l.mode,
            description: l.description,
            durationSec: l.durationSec,
          })),
          mobilityOptions: override || !visible ? undefined : r.mobilityOptions,
        };
      }),
    };
  },
});
