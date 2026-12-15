import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { internal } from "../_generated/api";
import { ROUTE_CACHE_TTL, VENUE_SNAPSHOT_TTL_MS } from "../lib/config";
import { travelComparisonValidator, venuePriceRangeValidator } from "../lib/validators";

export const reserveRoadRequest = internalMutation({
  args: {},
  returns: v.union(v.number(), v.null()),
  handler: async (ctx) => {
    const provider = "osrm";
    const entry = await ctx.db.query("routingLimits").withIndex("by_provider", (q) =>
      q.eq("provider", provider),
    ).unique();
    const now = Date.now();
    const startAt = Math.max(now, entry?.nextRequestAt ?? now);
    if (startAt > now + 12_000) return null;
    const nextRequestAt = startAt + 1200;
    if (entry) await ctx.db.patch(entry._id, { nextRequestAt });
    else await ctx.db.insert("routingLimits", { provider, nextRequestAt });
    return startAt;
  },
});

export const reservePlaceSearch = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const provider = "placesSearch";
    const entry = await ctx.db.query("routingLimits").withIndex("by_provider", (q) =>
      q.eq("provider", provider),
    ).unique();
    const now = Date.now();
    if (entry && entry.nextRequestAt > now) return false;
    const nextRequestAt = now + 650;
    if (entry) await ctx.db.patch(entry._id, { nextRequestAt });
    else await ctx.db.insert("routingLimits", { provider, nextRequestAt });
    return true;
  },
});

const diversityTagValidator = v.union(
  v.literal("balanced"),
  v.literal("fastest"),
  v.literal("fairest"),
  v.literal("cheapest"),
  v.literal("best_venue"),
  v.literal("metro"),
);

const venueSnapshotValidator = v.object({
  provider: v.union(
    v.literal("google"),
    v.literal("demo"),
    v.literal("openrouteservice"),
  ),
  providerPlaceId: v.string(),
  name: v.string(),
  formattedAddress: v.optional(v.string()),
  lat: v.number(),
  lng: v.number(),
  primaryType: v.optional(v.string()),
  types: v.array(v.string()),
  rating: v.optional(v.number()),
  userRatingCount: v.optional(v.number()),
  priceLevel: v.optional(v.string()),
  priceRangeInr: v.optional(venuePriceRangeValidator),
  openNow: v.optional(v.boolean()),
  websiteUri: v.optional(v.string()),
  googleMapsUri: v.optional(v.string()),
  photoReference: v.optional(v.string()),
  sourceFetchedAt: v.number(),
});

export const clearRecommendationsForPlan = internalMutation({
  args: { planId: v.id("plans") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const recs = await ctx.db
      .query("recommendations")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId))
      .collect();
    for (const rec of recs) {
      const routes = await ctx.db
        .query("routeOptions")
        .withIndex("by_recommendation", (q) =>
          q.eq("recommendationId", rec._id),
        )
        .collect();
      for (const r of routes) await ctx.db.delete(r._id);
      await ctx.db.delete(rec._id);
    }
    const votes = await ctx.db.query("votes").withIndex("by_plan", (q) => q.eq("planId", args.planId)).take(100);
    for (const vote of votes) await ctx.db.delete(vote._id);
    return null;
  },
});

export const setPlanStatus = internalMutation({
  args: {
    planId: v.id("plans"),
    status: v.union(
      v.literal("collecting"),
      v.literal("computing"),
      v.literal("ready"),
      v.literal("locked"),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const plan = await ctx.db.get(args.planId);
    if (!plan) return null;
    await ctx.db.patch(args.planId, {
      status: args.status,
      updatedAt: Date.now(),
      version: plan.version + 1,
    });
    return null;
  },
});

export const getRouteCacheEntry = internalQuery({
  args: {
    originGeohash: v.string(),
    destinationPlaceId: v.string(),
    travelMode: v.string(),
    timeBucket: v.string(),
  },
  returns: v.union(
    v.object({
      durationSeconds: v.number(),
      distanceMeters: v.number(),
      staticDurationSeconds: v.optional(v.number()),
      transitFareInr: v.optional(v.number()),
      condition: v.optional(v.string()),
      sourceFetchedAt: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("routeCache")
      .withIndex("by_key", (q) =>
        q
          .eq("originGeohash", args.originGeohash)
          .eq("destinationPlaceId", args.destinationPlaceId)
          .eq("travelMode", args.travelMode)
          .eq("timeBucket", args.timeBucket),
      )
      .unique();
    if (!row || row.expiresAt < Date.now()) return null;
    return {
      durationSeconds: row.durationSeconds,
      distanceMeters: row.distanceMeters,
      staticDurationSeconds: row.staticDurationSeconds,
      transitFareInr: row.transitFareInr,
      condition: row.condition,
      sourceFetchedAt: row.sourceFetchedAt,
    };
  },
});

export const upsertRouteCache = internalMutation({
  args: {
    originGeohash: v.string(),
    destinationPlaceId: v.string(),
    travelMode: v.string(),
    timeBucket: v.string(),
    durationSeconds: v.number(),
    distanceMeters: v.number(),
    staticDurationSeconds: v.optional(v.number()),
    transitFareInr: v.optional(v.number()),
    condition: v.optional(v.string()),
    sourceFetchedAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const ttl = ROUTE_CACHE_TTL[args.travelMode] ?? ROUTE_CACHE_TTL.DRIVE;
    const expiresAt = args.sourceFetchedAt + ttl;
    const existing = await ctx.db
      .query("routeCache")
      .withIndex("by_key", (q) =>
        q
          .eq("originGeohash", args.originGeohash)
          .eq("destinationPlaceId", args.destinationPlaceId)
          .eq("travelMode", args.travelMode)
          .eq("timeBucket", args.timeBucket),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { ...args, expiresAt });
    } else {
      await ctx.db.insert("routeCache", { ...args, expiresAt });
    }
    return null;
  },
});

export const insertVenueSnapshots = internalMutation({
  args: {
    planId: v.id("plans"),
    venues: v.array(venueSnapshotValidator),
  },
  returns: v.array(
    v.object({
      venueSnapshotId: v.id("venueSnapshots"),
      providerPlaceId: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const now = Date.now();
    const expiresAt = now + VENUE_SNAPSHOT_TTL_MS;
    const result: Array<{
      venueSnapshotId: import("../_generated/dataModel").Id<"venueSnapshots">;
      providerPlaceId: string;
    }> = [];

    for (const venue of args.venues) {
      const existing = await ctx.db
        .query("venueSnapshots")
        .withIndex("by_plan_and_place", (q) =>
          q.eq("planId", args.planId).eq("providerPlaceId", venue.providerPlaceId),
        )
        .unique();
      if (existing && existing.expiresAt > now) {
        result.push({
          venueSnapshotId: existing._id,
          providerPlaceId: venue.providerPlaceId,
        });
        continue;
      }
      const id = await ctx.db.insert("venueSnapshots", {
        planId: args.planId,
        ...venue,
        expiresAt,
      });
      result.push({ venueSnapshotId: id, providerPlaceId: venue.providerPlaceId });
    }
    return result;
  },
});

export const insertRecommendation = internalMutation({
  args: {
    planId: v.id("plans"),
    runId: v.id("recommendationRuns"),
    venueSnapshotId: v.optional(v.id("venueSnapshots")),
    venueName: v.string(),
    formattedAddress: v.optional(v.string()),
    neighbourhood: v.optional(v.string()),
    planScore: v.number(),
    scoreBreakdown: v.object({
      combinedTravelMinutes: v.number(),
      maxIndividualTravelMinutes: v.number(),
      timeImbalanceMinutes: v.number(),
      combinedEstimatedFareMin: v.number(),
      combinedEstimatedFareMax: v.number(),
      totalWalkingMinutes: v.number(),
      totalTransfers: v.number(),
      venueRating: v.optional(v.number()),
      venueReviewConfidence: v.number(),
      priceLevelPenalty: v.number(),
      openNowPenalty: v.number(),
      missingDataPenalty: v.number(),
      routeReliabilityPenalty: v.number(),
      estimatedDataPenalty: v.number(),
      travelScore: v.number(),
      fairnessPenalty: v.number(),
      hasslePenalty: v.number(),
      venueQualityBonus: v.number(),
      combinedCostInr: v.number(),
    }),
    explanationShort: v.string(),
    diversityTag: diversityTagValidator,
    rank: v.number(),
    venueRating: v.optional(v.number()),
    userRatingCount: v.optional(v.number()),
    priceLevel: v.optional(v.string()),
    openNow: v.optional(v.boolean()),
    googleMapsUri: v.optional(v.string()),
    photoReference: v.optional(v.string()),
    primaryType: v.optional(v.string()),
    sourceFetchedAt: v.number(),
    dataSource: v.union(v.literal("live"), v.literal("estimated"), v.literal("mock")),
    routes: v.array(
      v.object({
        participantId: v.id("participants"),
        legs: v.array(
          v.object({
            mode: v.string(),
            description: v.string(),
            durationSec: v.number(),
            costEstimateInr: v.optional(v.number()),
          }),
        ),
        totalDurationSec: v.number(),
        totalCostEstimateInr: v.number(),
        totalCostEstimateMinInr: v.number(),
        totalCostEstimateMaxInr: v.number(),
        distanceMeters: v.number(),
        walkingSec: v.number(),
        waitingSec: v.number(),
        transfers: v.number(),
        confidence: v.union(
          v.literal("live"),
          v.literal("estimated"),
          v.literal("range"),
          v.literal("unavailable"),
        ),
        summaryLabel: v.string(),
        primaryTravelMode: v.string(),
        travelComparison: v.optional(travelComparisonValidator),
        mobilityOptions: v.array(v.any()),
        dataSource: v.union(
          v.literal("live"),
          v.literal("estimated"),
          v.literal("mock"),
          v.literal("unavailable"),
        ),
        sourceFetchedAt: v.number(),
        encodedPolyline: v.optional(v.string()),
        routeUnavailable: v.optional(v.boolean()),
        unavailableReason: v.optional(v.string()),
      }),
    ),
  },
  returns: v.id("recommendations"),
  handler: async (ctx, args) => {
    const recId = await ctx.db.insert("recommendations", {
      planId: args.planId,
      runId: args.runId,
      venueSnapshotId: args.venueSnapshotId,
      venueName: args.venueName,
      formattedAddress: args.formattedAddress,
      neighbourhood: args.neighbourhood,
      planScore: args.planScore,
      scoreBreakdown: args.scoreBreakdown,
      explanationShort: args.explanationShort,
      diversityTag: args.diversityTag,
      rank: args.rank,
      venueRating: args.venueRating,
      userRatingCount: args.userRatingCount,
      priceLevel: args.priceLevel,
      openNow: args.openNow,
      googleMapsUri: args.googleMapsUri,
      photoReference: args.photoReference,
      primaryType: args.primaryType,
      sourceFetchedAt: args.sourceFetchedAt,
      dataSource: args.dataSource,
    });
    for (const r of args.routes) {
      await ctx.db.insert("routeOptions", {
        recommendationId: recId,
        participantId: r.participantId,
        legs: r.legs,
        totalDurationSec: r.totalDurationSec,
        totalCostEstimateInr: r.totalCostEstimateInr,
        totalCostEstimateMinInr: r.totalCostEstimateMinInr,
        totalCostEstimateMaxInr: r.totalCostEstimateMaxInr,
        distanceMeters: r.distanceMeters,
        walkingSec: r.walkingSec,
        waitingSec: r.waitingSec,
        transfers: r.transfers,
        confidence: r.confidence,
        summaryLabel: r.summaryLabel,
        primaryTravelMode: r.primaryTravelMode,
        travelComparison: r.travelComparison,
        mobilityOptions: r.mobilityOptions,
        dataSource: r.dataSource,
        sourceFetchedAt: r.sourceFetchedAt,
        encodedPolyline: r.encodedPolyline,
        routeUnavailable: r.routeUnavailable,
        unavailableReason: r.unavailableReason,
      });
    }
    return recId;
  },
});

export const completeRun = internalMutation({
  args: {
    runId: v.id("recommendationRuns"),
    planId: v.id("plans"),
    candidateCount: v.number(),
    providerCalls: v.number(),
    routeMatrixElementCount: v.number(),
    cacheHits: v.number(),
    error: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.runId, {
      status: args.error ? "failed" : "completed",
      completedAt: Date.now(),
      candidateCount: args.candidateCount,
      error: args.error,
      errorMessage: args.error,
      providerCalls: args.providerCalls,
      routeMatrixElementCount: args.routeMatrixElementCount,
      cacheHits: args.cacheHits,
    });
    await ctx.scheduler.runAfter(0, internal.orchestration.internal.setPlanStatus, {
      planId: args.planId,
      status: args.error ? "collecting" : "ready",
    });
    return null;
  },
});
