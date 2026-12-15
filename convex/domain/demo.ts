import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { internal } from "../_generated/api";
import { toGeohash } from "../lib/geohash";
import {
  BENGALURU_LANDMARKS,
  SAMPLE_DINNER_FRIENDS,
  landmarkById,
  landmarkToOrigin,
} from "../lib/bengaluruDemo";
import { getConfig } from "../lib/config";

function generateInviteToken(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let token = "";
  for (let i = 0; i < 12; i++) {
    token += chars[Math.floor(Math.random() * chars.length)];
  }
  return token;
}

export const listLandmarks = query({
  args: {},
  returns: v.array(
    v.object({
      id: v.string(),
      name: v.string(),
      area: v.string(),
      lat: v.number(),
      lng: v.number(),
    }),
  ),
  handler: async () => BENGALURU_LANDMARKS,
});

/**
 * Prefills a four-friend dinner plan with verified Bengaluru landmarks,
 * then schedules recommendations (ORS when configured, otherwise labeled mock).
 */
export const createSampleDinnerDemo = mutation({
  args: {
    guestId: v.string(),
    /** Force labeled mock routes even when an ORS key exists. */
    forceMockRoutes: v.optional(v.boolean()),
  },
  returns: v.object({
    planId: v.id("plans"),
    inviteToken: v.string(),
    routingHint: v.string(),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const inviteToken = generateInviteToken();
    const config = getConfig();
    const useMockRoutes =
      args.forceMockRoutes === true ||
      config.useMockProviderData ||
      config.routingProvider === "mock" ||
      !config.openRouteServiceApiKey;

    const planId = await ctx.db.insert("plans", {
      creatorName: SAMPLE_DINNER_FRIENDS[0].name,
      inviteToken,
      mode: "dine",
      activityType: "restaurant",
      activityCategory: "restaurant",
      activityDetail: useMockRoutes
        ? "Sample dinner demo (MOCK route estimates)"
        : "Sample dinner demo",
      searchRadiusMeters: 12000,
      status: "collecting",
      scheduledAt: now + 4 * 3600000,
      flexibilityWindowMinutes: 60,
      groupSettings: {
        preset: "fairest",
        fairnessSlider: 0.5,
        maxIndividualMinutes: 90,
      },
      cityId: "bengaluru",
      demoProfile: "dinner_minmax",
      rankingMode: "minmax",
      forceMockRoutes: useMockRoutes,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    let creatorParticipantId = null as
      | import("../_generated/dataModel").Id<"participants">
      | null;

    for (let i = 0; i < SAMPLE_DINNER_FRIENDS.length; i++) {
      const friend = SAMPLE_DINNER_FRIENDS[i];
      const landmark = landmarkById(friend.landmarkId);
      if (!landmark) continue;
      const originInput = landmarkToOrigin(landmark);
      const guestId = friend.isCreator
        ? args.guestId
        : `demo-${inviteToken}-${i}`;

      const participantId = await ctx.db.insert("participants", {
        planId,
        displayName: friend.name,
        guestId,
        originVisibility: "exact",
        isCreator: friend.isCreator,
        joinedAt: now,
        origin: {
          lat: originInput.lat,
          lng: originInput.lng,
          geohash: toGeohash(originInput.lat, originInput.lng),
          label: originInput.label,
          placeId: originInput.placeId,
          precision: "exact",
        },
        originPlaceId: originInput.placeId,
        originLabel: originInput.formattedAddress,
        originDisplayName: originInput.displayName,
        originFormattedAddress: originInput.formattedAddress,
        originLat: originInput.lat,
        originLng: originInput.lng,
        travelConstraints: {
          preferredModes: [friend.travelMode],
        },
      });

      if (friend.isCreator) creatorParticipantId = participantId;
    }

    if (!creatorParticipantId) {
      throw new Error("Failed to seed sample dinner participants");
    }

    // Mark computing + schedule run (same path as requestRecommendations).
    const runId = await ctx.db.insert("recommendationRuns", {
      planId,
      preset: "fairest",
      status: "running",
      startedAt: now,
      providerCalls: 0,
      cacheHits: 0,
    });

    await ctx.db.patch(planId, {
      status: "computing",
      recommendationRequestedAt: now,
      updatedAt: now,
      version: 2,
    });

    await ctx.scheduler.runAfter(
      0,
      internal.orchestration.runRecommendation.runRecommendation,
      { planId, runId },
    );

    return {
      planId,
      inviteToken,
      routingHint: useMockRoutes
        ? "mock (labeled sample estimates)"
        : "openrouteservice",
    };
  },
});
