import { v } from "convex/values";

export const travelComparisonValidator = v.object({
  preferredMode: v.optional(v.string()),
  maxBudgetInr: v.optional(v.number()),
  maxMinutes: v.optional(v.number()),
  allowedModes: v.optional(v.array(v.string())),
  modes: v.array(v.object({
    mode: v.string(),
    durationSec: v.number(),
    source: v.union(v.literal("google"), v.literal("openrouteservice"), v.literal("osrm"), v.literal("mock")),
    distanceMeters: v.optional(v.number()),
    fare: v.optional(v.object({ min: v.number(), max: v.number() })),
    excluded: v.optional(v.string()),
  })),
});

export const tripLimitFields = {
  allowedModes: v.optional(v.array(v.string())),
  maxBudgetInr: v.optional(v.number()),
  maxMinutes: v.optional(v.number()),
};

export const venuePriceRangeValidator = v.object({
  min: v.number(),
  max: v.optional(v.number()),
});

export const presetValidator = v.union(
  v.literal("balanced"),
  v.literal("fastest"),
  v.literal("fairest"),
  v.literal("cheapest"),
  v.literal("metro_friendly"),
  v.literal("best_venue"),
  v.literal("least_hassle"),
);

export const planModeValidator = v.union(
  v.literal("meet"),
  v.literal("movie"),
  v.literal("dine"),
  v.literal("shared_dest"),
  v.literal("group"),
);

export const activityCategoryValidator = v.union(
  v.literal("restaurant"),
  v.literal("cafe"),
  v.literal("bakery"),
  v.literal("dessert"),
  v.literal("bar"),
  v.literal("movie_theater"),
  v.literal("bowling"),
  v.literal("amusement"),
  v.literal("tourist_attraction"),
  v.literal("shopping_mall"),
  v.literal("park"),
  v.literal("gym"),
  v.literal("sports_complex"),
  v.literal("badminton"),
  v.literal("football_turf"),
  v.literal("swimming_pool"),
  v.literal("stadium"),
  v.literal("coworking"),
  v.literal("library"),
  v.literal("custom"),
);

export const originInputValidator = v.object({
  lat: v.number(),
  lng: v.number(),
  label: v.optional(v.string()),
  displayName: v.optional(v.string()),
  formattedAddress: v.optional(v.string()),
  placeId: v.optional(v.string()),
  precision: v.optional(
    v.union(
      v.literal("exact"),
      v.literal("neighbourhood"),
      v.literal("hidden"),
    ),
  ),
});

export const visibilityValidator = v.union(
  v.literal("exact"),
  v.literal("approx"),
  v.literal("algorithm_only"),
);
