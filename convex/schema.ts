import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { travelComparisonValidator, venuePriceRangeValidator } from "./lib/validators";

const originValidator = v.object({
  lat: v.number(),
  lng: v.number(),
  geohash: v.string(),
  label: v.optional(v.string()),
  placeId: v.optional(v.string()),
  precision: v.union(
    v.literal("exact"),
    v.literal("neighbourhood"),
    v.literal("hidden"),
  ),
});

const travelConstraintsValidator = v.object({
  maxMinutes: v.optional(v.number()),
  maxBudgetInr: v.optional(v.number()),
  maxWalkingMinutes: v.optional(v.number()),
  maxTransfers: v.optional(v.number()),
  preferMetro: v.optional(v.boolean()),
  avoidBuses: v.optional(v.boolean()),
  willingBikeTaxi: v.optional(v.boolean()),
  preferredModes: v.optional(v.array(v.string())),
  allowedModes: v.optional(v.array(v.string())),
});

const groupSettingsValidator = v.object({
  preset: v.union(
    v.literal("balanced"),
    v.literal("fastest"),
    v.literal("fairest"),
    v.literal("cheapest"),
    v.literal("metro_friendly"),
    v.literal("best_venue"),
    v.literal("least_hassle"),
  ),
  fairnessSlider: v.optional(v.number()),
  maxIndividualMinutes: v.optional(v.number()),
  minVenueRating: v.optional(v.number()),
});

const legValidator = v.object({
  mode: v.string(),
  description: v.string(),
  durationSec: v.number(),
  costEstimateInr: v.optional(v.number()),
  providerId: v.optional(v.id("providers")),
});

const mobilityOptionValidator = v.object({
  provider: v.string(),
  label: v.string(),
  mode: v.string(),
  durationMinutes: v.number(),
  distanceKm: v.number(),
  fareMinInr: v.optional(v.number()),
  fareMaxInr: v.optional(v.number()),
  fareType: v.union(
    v.literal("live"),
    v.literal("estimated"),
    v.literal("unavailable"),
  ),
  bookingUrl: v.optional(v.string()),
  bookingUrlType: v.optional(v.string()),
  sourceFetchedAt: v.number(),
  note: v.optional(v.string()),
  dataSource: v.union(
    v.literal("live"),
    v.literal("estimated"),
    v.literal("mock"),
    v.literal("unavailable"),
  ),
});

const scoreBreakdownValidator = v.object({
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
  /** Midpoint fare for backward-compatible UI */
  combinedCostInr: v.number(),
});

export default defineSchema({
  routingLimits: defineTable({
    provider: v.string(),
    nextRequestAt: v.number(),
  }).index("by_provider", ["provider"]),
  users: defineTable({
    tokenIdentifier: v.optional(v.string()),
    name: v.string(),
    email: v.optional(v.string()),
    defaultCityId: v.string(),
    travelPrefs: v.optional(travelConstraintsValidator),
    createdAt: v.number(),
  }).index("by_token", ["tokenIdentifier"]),

  plans: defineTable({
    creatorName: v.string(),
    inviteToken: v.string(),
    /** Read-only results share token — hides exact origins by default. */
    shareToken: v.optional(v.string()),
    mode: v.union(
      v.literal("meet"),
      v.literal("movie"),
      v.literal("dine"),
      v.literal("shared_dest"),
      v.literal("group"),
    ),
    activityType: v.string(),
    activityCategory: v.optional(v.string()),
    activityQuery: v.optional(v.string()),
    activityDetail: v.optional(v.string()),
    searchRadiusMeters: v.optional(v.number()),
    minVenueRating: v.optional(v.number()),
    openNowOnly: v.optional(v.boolean()),
    maxPriceLevel: v.optional(v.string()),
    status: v.union(
      v.literal("draft"),
      v.literal("collecting"),
      v.literal("computing"),
      v.literal("ready"),
      v.literal("locked"),
    ),
    scheduledAt: v.number(),
    recommendationRequestedAt: v.optional(v.number()),
    flexibilityWindowMinutes: v.optional(v.number()),
    finalDestination: v.optional(
      v.object({
        lat: v.number(),
        lng: v.number(),
        label: v.string(),
      }),
    ),
    groupSettings: groupSettingsValidator,
    selectedRecommendationId: v.optional(v.id("recommendations")),
    cityId: v.string(),
    /** dinner_minmax = verified restaurants + minimax commute ranking (ORS demo). */
    demoProfile: v.optional(v.literal("dinner_minmax")),
    /** When true, dinner demo uses labeled heuristic routes instead of ORS. */
    forceMockRoutes: v.optional(v.boolean()),
    /** Use group travel ranking for organizer plans. */
    rankingMode: v.optional(
      v.union(v.literal("minmax"), v.literal("preset")),
    ),
    version: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_invite_token", ["inviteToken"])
    .index("by_share_token", ["shareToken"])
    .index("by_status", ["status"]),

  participants: defineTable({
    planId: v.id("plans"),
    displayName: v.string(),
    guestId: v.optional(v.string()),
    origin: v.optional(originValidator),
    originPlaceId: v.optional(v.string()),
    originLabel: v.optional(v.string()),
    originDisplayName: v.optional(v.string()),
    originFormattedAddress: v.optional(v.string()),
    originLat: v.optional(v.number()),
    originLng: v.optional(v.number()),
    originVisibility: v.union(
      v.literal("exact"),
      v.literal("approx"),
      v.literal("algorithm_only"),
    ),
    travelConstraints: v.optional(travelConstraintsValidator),
    isCreator: v.boolean(),
    joinedAt: v.number(),
  })
    .index("by_plan", ["planId"])
    .index("by_plan_and_guest", ["planId", "guestId"]),

  venueSnapshots: defineTable({
    planId: v.id("plans"),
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
    expiresAt: v.number(),
  })
    .index("by_plan", ["planId"])
    .index("by_plan_and_place", ["planId", "providerPlaceId"]),

  providers: defineTable({
    type: v.union(
      v.literal("mobility"),
      v.literal("cinema"),
      v.literal("restaurant"),
      v.literal("activity"),
    ),
    name: v.string(),
    integrationLevel: v.number(),
    deepLinkTemplate: v.optional(v.string()),
    cities: v.array(v.string()),
  }),

  recommendationRuns: defineTable({
    planId: v.id("plans"),
    preset: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("running"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    candidateCount: v.optional(v.number()),
    error: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    providerCalls: v.optional(v.number()),
    routeMatrixElementCount: v.optional(v.number()),
    cacheHits: v.optional(v.number()),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index("by_plan", ["planId"]),

  recommendations: defineTable({
    planId: v.id("plans"),
    runId: v.id("recommendationRuns"),
    venueSnapshotId: v.optional(v.id("venueSnapshots")),
    venueId: v.optional(v.id("venues")),
    venueName: v.string(),
    formattedAddress: v.optional(v.string()),
    neighbourhood: v.optional(v.string()),
    planScore: v.number(),
    scoreBreakdown: scoreBreakdownValidator,
    explanationShort: v.string(),
    explanationLong: v.optional(v.string()),
    diversityTag: v.union(
      v.literal("balanced"),
      v.literal("fastest"),
      v.literal("fairest"),
      v.literal("cheapest"),
      v.literal("best_venue"),
      v.literal("metro"),
    ),
    rank: v.number(),
    venueRating: v.optional(v.number()),
    userRatingCount: v.optional(v.number()),
    priceLevel: v.optional(v.string()),
    openNow: v.optional(v.boolean()),
    googleMapsUri: v.optional(v.string()),
    photoReference: v.optional(v.string()),
    primaryType: v.optional(v.string()),
    sourceFetchedAt: v.number(),
    dataSource: v.union(
      v.literal("live"),
      v.literal("estimated"),
      v.literal("mock"),
    ),
  })
    .index("by_plan", ["planId"])
    .index("by_plan_and_rank", ["planId", "rank"]),

  routeOptions: defineTable({
    recommendationId: v.id("recommendations"),
    participantId: v.id("participants"),
    legs: v.array(legValidator),
    totalDurationSec: v.number(),
    totalCostEstimateInr: v.number(),
    totalCostEstimateMinInr: v.optional(v.number()),
    totalCostEstimateMaxInr: v.optional(v.number()),
    distanceMeters: v.optional(v.number()),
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
    primaryTravelMode: v.optional(v.string()),
    selectedTravelMode: v.optional(v.string()),
    travelComparison: v.optional(travelComparisonValidator),
    mobilityOptions: v.optional(v.array(mobilityOptionValidator)),
    dataSource: v.optional(
      v.union(
        v.literal("live"),
        v.literal("estimated"),
        v.literal("mock"),
        v.literal("unavailable"),
      ),
    ),
    sourceFetchedAt: v.optional(v.number()),
    /** Encoded polyline for map animation (street / transit geometry). */
    encodedPolyline: v.optional(v.string()),
    routeUnavailable: v.optional(v.boolean()),
    unavailableReason: v.optional(v.string()),
  })
    .index("by_recommendation", ["recommendationId"])
    .index("by_participant", ["participantId"]),

  votes: defineTable({
    planId: v.id("plans"),
    participantId: v.id("participants"),
    recommendationId: v.id("recommendations"),
    rank: v.optional(v.number()),
    comment: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_plan", ["planId"])
    .index("by_participant", ["participantId"])
    .index("by_recommendation", ["recommendationId"]),

  routeCache: defineTable({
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
    expiresAt: v.number(),
  }).index("by_key", [
    "originGeohash",
    "destinationPlaceId",
    "travelMode",
    "timeBucket",
  ]),
});
