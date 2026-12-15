import { v, type Infer } from "convex/values";
import { mutation, query, internalQuery, type MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import {
  planModeValidator,
  presetValidator,
  activityCategoryValidator,
} from "../lib/validators";
import { defaultCategoryForMode } from "../lib/categories";
import { DEFAULT_SEARCH_RADIUS_METERS } from "../lib/config";
import { canViewTripOrigin, getParticipantForGuest, getPlanByInviteToken, requirePlan } from "../lib/auth";
import { rescoreFromCached } from "../lib/scoring/planScore";
import type { Preset } from "../lib/scoring/planScore";
import { toGeohash } from "../lib/geohash";
import { originInputValidator, tripLimitFields } from "../lib/validators";
import { MAX_GROUP_SIZE, normalizePersonName, validateMeetupArea, validateTripLimits } from "../lib/planningLimits";

function generateInviteToken(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let token = "";
  for (let i = 0; i < 12; i++) {
    token += chars[Math.floor(Math.random() * chars.length)];
  }
  return token;
}

const planSummaryValidator = v.object({
  _id: v.id("plans"),
  mode: v.string(),
  activityType: v.string(),
  activityCategory: v.optional(v.string()),
  activityQuery: v.optional(v.string()),
  activityDetail: v.optional(v.string()),
  searchRadiusMeters: v.optional(v.number()),
  minVenueRating: v.optional(v.number()),
  openNowOnly: v.optional(v.boolean()),
  status: v.string(),
  scheduledAt: v.number(),
  inviteToken: v.string(),
  shareToken: v.optional(v.string()),
  groupSettings: v.object({ preset: v.string() }),
  selectedRecommendationId: v.optional(v.id("recommendations")),
  creatorName: v.string(),
  demoProfile: v.optional(v.literal("dinner_minmax")),
  rankingMode: v.optional(v.union(v.literal("minmax"), v.literal("preset"))),
});

export const create = mutation({
  args: {
    creatorName: v.string(),
    mode: planModeValidator,
    activityType: v.string(),
    activityCategory: v.optional(activityCategoryValidator),
    activityQuery: v.optional(v.string()),
    activityDetail: v.optional(v.string()),
    scheduledAt: v.number(),
    preset: v.optional(presetValidator),
    searchRadiusMeters: v.optional(v.number()),
    minVenueRating: v.optional(v.number()),
    openNowOnly: v.optional(v.boolean()),
    maxPriceLevel: v.optional(v.string()),
    maxIndividualMinutes: v.optional(v.number()),
    demoProfile: v.optional(v.literal("dinner_minmax")),
    guestId: v.string(),
  },
  returns: v.object({
    planId: v.id("plans"),
    inviteToken: v.string(),
    participantId: v.id("participants"),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const creatorName = normalizePersonName(args.creatorName);
    const inviteToken = generateInviteToken();
    const preset = args.preset ?? "balanced";
    const activityCategory =
      args.activityCategory ?? defaultCategoryForMode(args.mode);

    const planId = await ctx.db.insert("plans", {
      creatorName,
      inviteToken,
      mode: args.mode,
      activityType: args.activityType,
      activityCategory,
      activityQuery: args.activityQuery,
      activityDetail: args.activityDetail,
      searchRadiusMeters: args.searchRadiusMeters ?? DEFAULT_SEARCH_RADIUS_METERS,
      minVenueRating: args.minVenueRating,
      openNowOnly: args.openNowOnly,
      maxPriceLevel: args.maxPriceLevel,
      status: "collecting",
      scheduledAt: args.scheduledAt,
      flexibilityWindowMinutes: 60,
      groupSettings: {
        preset,
        fairnessSlider: 0.5,
        maxIndividualMinutes: args.maxIndividualMinutes,
      },
      cityId: "group_area",
      demoProfile: args.demoProfile,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    const participantId = await ctx.db.insert("participants", {
      planId,
      displayName: creatorName,
      guestId: args.guestId,
      originVisibility: "algorithm_only",
      isCreator: true,
      joinedAt: now,
    });

    return { planId, inviteToken, participantId };
  },
});

const organizerPersonValidator = v.object({
  displayName: v.string(),
  origin: v.optional(originInputValidator),
  preferredModes: v.optional(v.array(v.string())),
  ...tripLimitFields,
  /** Empty slot reserved for an invited friend. */
  inviteSlot: v.optional(v.boolean()),
});

function originFields(input?: Infer<typeof originInputValidator>) {
  const label = input?.formattedAddress ?? input?.label ?? input?.displayName;
  return {
    origin: input ? {
      lat: input.lat,
      lng: input.lng,
      geohash: toGeohash(input.lat, input.lng),
      label,
      placeId: input.placeId,
      precision: input.precision ?? ("exact" as const),
    } : undefined,
    originPlaceId: input?.placeId,
    originLabel: label,
    originDisplayName: input?.displayName ?? input?.label,
    originFormattedAddress: input?.formattedAddress ?? input?.label,
    originLat: input?.lat,
    originLng: input?.lng,
  };
}

function canEditPerson(person: Doc<"participants">, plan: Doc<"plans">) {
  return person.isCreator || !person.guestId ||
    person.guestId.startsWith(`organizer-${plan.inviteToken}-`) ||
    person.guestId.startsWith(`demo-${plan.inviteToken}-`);
}

async function queueRecommendations(
  ctx: MutationCtx,
  planId: Id<"plans">,
  preset: Preset,
  now: number,
) {
  const runId = await ctx.db.insert("recommendationRuns", {
    planId, preset, status: "running", startedAt: now, providerCalls: 0, cacheHits: 0,
  });
  await ctx.scheduler.runAfter(
    0, internal.orchestration.runRecommendation.runRecommendation, { planId, runId },
  );
  return runId;
}

/**
 * Organizer enters multiple people (with optional invite slots) in one plan.
 * When every person has an origin and there are ≥2, recommendations can auto-run.
 */
export const createWithParticipants = mutation({
  args: {
    guestId: v.string(),
    creatorName: v.string(),
    mode: planModeValidator,
    activityType: v.string(),
    activityCategory: v.optional(activityCategoryValidator),
    activityDetail: v.optional(v.string()),
    scheduledAt: v.number(),
    people: v.array(organizerPersonValidator),
    autoCompute: v.optional(v.boolean()),
    forceMockRoutes: v.optional(v.boolean()),
    demoProfile: v.optional(v.literal("dinner_minmax")),
  },
  returns: v.object({
    planId: v.id("plans"),
    inviteToken: v.string(),
    shareToken: v.string(),
    creatorParticipantId: v.id("participants"),
    autoComputeStarted: v.boolean(),
  }),
  handler: async (ctx, args) => {
    if (args.people.length < 2 || args.people.length > MAX_GROUP_SIZE) {
      throw new Error(`Use between 2 and ${MAX_GROUP_SIZE} people.`);
    }
    args.people.forEach(validateTripLimits);
    validateMeetupArea(args.people.map((person) => person.origin), args.forceMockRoutes);
    const creatorName = normalizePersonName(args.creatorName, "You");
    const now = Date.now();
    const inviteToken = generateInviteToken();
    const shareToken = generateInviteToken();
    const activityCategory =
      args.activityCategory ?? defaultCategoryForMode(args.mode);

    const planId = await ctx.db.insert("plans", {
      creatorName,
      inviteToken,
      shareToken,
      mode: args.mode,
      activityType: args.activityType,
      activityCategory,
      activityDetail: args.activityDetail,
      searchRadiusMeters: DEFAULT_SEARCH_RADIUS_METERS,
      status: "collecting",
      scheduledAt: args.scheduledAt,
      flexibilityWindowMinutes: 60,
      groupSettings: {
        preset: "fairest",
        fairnessSlider: 0.5,
      },
      cityId: args.forceMockRoutes ? "bengaluru" : "group_area",
      demoProfile: args.demoProfile,
      forceMockRoutes: args.forceMockRoutes === true,
      rankingMode: "minmax",
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    let creatorParticipantId: import("../_generated/dataModel").Id<"participants"> | null =
      null;

    for (let i = 0; i < args.people.length; i++) {
      const person = args.people[i];
      const isCreator = i === 0;
      const participantId = await ctx.db.insert("participants", {
        planId,
        displayName: normalizePersonName(person.displayName, isCreator ? creatorName : `Friend ${i}`),
        guestId: isCreator ? args.guestId : undefined,
        originVisibility: "algorithm_only",
        isCreator,
        joinedAt: now,
        ...originFields(person.origin),
        travelConstraints: {
          preferredModes: person.preferredModes,
          allowedModes: person.allowedModes,
          maxBudgetInr: person.maxBudgetInr,
          maxMinutes: person.maxMinutes,
        },
      });
      if (isCreator) creatorParticipantId = participantId;
    }

    if (!creatorParticipantId) {
      throw new Error("Failed to create organizer participant");
    }

    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", planId))
      .collect();
    const withOrigin = participants.filter((p) => p.origin);
    const autoCompute =
      args.autoCompute !== false && withOrigin.length >= 2 && withOrigin.length === participants.length;

    if (autoCompute) {
      await ctx.db.patch(planId, {
        status: "computing",
        recommendationRequestedAt: now,
        updatedAt: now,
        version: 2,
      });
      await queueRecommendations(ctx, planId, "fairest", now);
    }

    return {
      planId,
      inviteToken,
      shareToken,
      creatorParticipantId,
      autoComputeStarted: autoCompute,
    };
  },
});

export const getOrganizerDraft = query({
  args: { planId: v.id("plans"), guestId: v.string() },
  returns: v.union(v.null(), v.object({
    plan: planSummaryValidator,
    version: v.number(),
    forceMockRoutes: v.boolean(),
    people: v.array(v.object({
      id: v.id("participants"),
      displayName: v.string(),
      editable: v.boolean(),
      hasOrigin: v.boolean(),
      origin: v.optional(originInputValidator),
      preferredModes: v.optional(v.array(v.string())),
      ...tripLimitFields,
    })),
  })),
  handler: async (ctx, { planId, guestId }) => {
    const plan = await ctx.db.get(planId);
    if (!plan || plan.rankingMode !== "minmax") return null;
    const organizer = await getParticipantForGuest(ctx, planId, guestId);
    if (!organizer?.isCreator) return null;
    const participants = await ctx.db.query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", planId)).take(101);
    return {
      plan: mapPlan(plan),
      version: plan.version,
      forceMockRoutes: plan.forceMockRoutes === true,
      people: participants.map((person) => {
        const editable = canEditPerson(person, plan);
        return {
          id: person._id,
          displayName: person.displayName,
          editable,
          hasOrigin: Boolean(person.origin),
          preferredModes: person.travelConstraints?.preferredModes,
          allowedModes: person.travelConstraints?.allowedModes,
          maxBudgetInr: person.travelConstraints?.maxBudgetInr,
          maxMinutes: person.travelConstraints?.maxMinutes,
          origin: editable && person.origin ? {
            lat: person.origin.lat,
            lng: person.origin.lng,
            placeId: person.originPlaceId ?? person.origin.placeId,
            label: person.originLabel ?? person.origin.label,
            displayName: person.originDisplayName,
            formattedAddress: person.originFormattedAddress,
            precision: person.origin.precision,
          } : undefined,
        };
      }),
    };
  },
});

export const updateOrganizerPlan = mutation({
  args: {
    planId: v.id("plans"),
    guestId: v.string(),
    version: v.number(),
    mode: planModeValidator,
    activityCategory: activityCategoryValidator,
    activityType: v.string(),
    scheduledAt: v.number(),
    forceMockRoutes: v.boolean(),
    people: v.array(v.object({
      ...organizerPersonValidator.fields,
      id: v.optional(v.id("participants")),
    })),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    const organizer = await getParticipantForGuest(ctx, args.planId, args.guestId);
    if (!organizer?.isCreator || plan.rankingMode !== "minmax") {
      throw new Error("Only the organizer can edit this plan");
    }
    if (plan.status === "computing" || plan.version !== args.version) {
      throw new Error("The plan changed while you were editing. Reopen the editor and try again.");
    }

    const participants = await ctx.db.query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId)).take(101);
    const editable = new Map(participants.filter((p) => canEditPerson(p, plan)).map((p) => [p._id, p]));
    const updates = new Map(args.people.flatMap((p) => p.id ? [[p.id, p] as const] : []));
    const creator = updates.get(organizer._id);
    if (!creator?.origin || creator.inviteSlot) throw new Error("Choose your starting location");
    if ([...updates.keys()].some((id) => !editable.has(id)) ||
      updates.size !== args.people.filter((p) => p.id).length) {
      throw new Error("Someone joined while you were editing. Reopen the editor and try again.");
    }

    const joined = participants.filter((p) => !editable.has(p._id));
    const peopleCount = joined.length + args.people.length;
    if (peopleCount < 2 || peopleCount > MAX_GROUP_SIZE) throw new Error(`Use between 2 and ${MAX_GROUP_SIZE} people.`);
    args.people.forEach(validateTripLimits);
    validateMeetupArea([...joined, ...args.people].map((person) => person.origin), args.forceMockRoutes);
    const creatorName = normalizePersonName(creator.displayName, "You");
    const readyCount = joined.filter((p) => p.origin).length + args.people.filter((p) => p.origin).length;
    const compute = readyCount >= 2 && readyCount === peopleCount;
    const now = Date.now();

    for (const person of editable.values()) {
      if (!updates.has(person._id)) await ctx.db.delete(person._id);
    }
    for (const [index, person] of args.people.entries()) {
      const existing = person.id ? editable.get(person.id) : undefined;
      const fields = {
        displayName: normalizePersonName(person.displayName, existing?.isCreator ? creatorName : `Friend ${index + 1}`),
        ...originFields(person.origin),
        travelConstraints: {
          ...existing?.travelConstraints,
          preferredModes: person.preferredModes,
          allowedModes: person.allowedModes,
          maxBudgetInr: person.maxBudgetInr,
          maxMinutes: person.maxMinutes,
        },
      };
      if (existing) {
        await ctx.db.patch(existing._id, {
          ...fields,
          guestId: existing.isCreator ? existing.guestId : undefined,
        });
      } else {
        await ctx.db.insert("participants", {
          ...fields, planId: args.planId, isCreator: false,
          originVisibility: "algorithm_only", joinedAt: now,
        });
      }
    }

    await ctx.runMutation(internal.orchestration.internal.clearRecommendationsForPlan, { planId: args.planId });
    await ctx.db.patch(args.planId, {
      creatorName,
      mode: args.mode,
      activityType: args.activityType,
      activityCategory: args.activityCategory,
      scheduledAt: args.scheduledAt,
      forceMockRoutes: args.forceMockRoutes,
      cityId: args.forceMockRoutes ? "bengaluru" : "group_area",
      demoProfile: undefined,
      activityDetail: plan.demoProfile ? undefined : plan.activityDetail,
      status: compute ? "computing" : "collecting",
      selectedRecommendationId: undefined,
      recommendationRequestedAt: compute ? now : undefined,
      updatedAt: now,
      version: plan.version + 1,
    });
    if (compute) await queueRecommendations(ctx, args.planId, plan.groupSettings.preset as Preset, now);
    return null;
  },
});

export const ensureShareToken = mutation({
  args: { planId: v.id("plans"), guestId: v.string() },
  returns: v.object({ shareToken: v.string() }),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    const participant = await ctx.db
      .query("participants")
      .withIndex("by_plan_and_guest", (q) =>
        q.eq("planId", args.planId).eq("guestId", args.guestId),
      )
      .unique();
    if (!participant?.isCreator) {
      throw new Error("Only the organizer can create a share link");
    }
    if (plan.shareToken) return { shareToken: plan.shareToken };
    const shareToken = generateInviteToken();
    await ctx.db.patch(args.planId, { shareToken, updatedAt: Date.now() });
    return { shareToken };
  },
});

export const updateSearchSettings = mutation({
  args: {
    planId: v.id("plans"),
    guestId: v.string(),
    activityCategory: v.optional(activityCategoryValidator),
    activityQuery: v.optional(v.string()),
    searchRadiusMeters: v.optional(v.number()),
    minVenueRating: v.optional(v.number()),
    openNowOnly: v.optional(v.boolean()),
    maxPriceLevel: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    const participant = await ctx.db
      .query("participants")
      .withIndex("by_plan_and_guest", (q) =>
        q.eq("planId", args.planId).eq("guestId", args.guestId),
      )
      .unique();
    if (!participant?.isCreator) throw new Error("Only creator can update search settings");

    await ctx.db.patch(args.planId, {
      activityCategory: args.activityCategory ?? plan.activityCategory,
      activityQuery: args.activityQuery ?? plan.activityQuery,
      searchRadiusMeters: args.searchRadiusMeters ?? plan.searchRadiusMeters,
      minVenueRating: args.minVenueRating ?? plan.minVenueRating,
      openNowOnly: args.openNowOnly ?? plan.openNowOnly,
      maxPriceLevel: args.maxPriceLevel ?? plan.maxPriceLevel,
      updatedAt: Date.now(),
      version: plan.version + 1,
    });
    return null;
  },
});

function mapPlan(plan: {
  _id: import("../_generated/dataModel").Id<"plans">;
  mode: string;
  activityType: string;
  activityCategory?: string;
  activityQuery?: string;
  activityDetail?: string;
  searchRadiusMeters?: number;
  minVenueRating?: number;
  openNowOnly?: boolean;
  status: string;
  scheduledAt: number;
  inviteToken: string;
  groupSettings: { preset: string };
  selectedRecommendationId?: import("../_generated/dataModel").Id<"recommendations">;
  creatorName: string;
  demoProfile?: "dinner_minmax";
  shareToken?: string;
  rankingMode?: "minmax" | "preset";
}) {
  return {
    _id: plan._id,
    mode: plan.mode,
    activityType: plan.activityType,
    activityCategory: plan.activityCategory,
    activityQuery: plan.activityQuery,
    activityDetail: plan.activityDetail,
    searchRadiusMeters: plan.searchRadiusMeters,
    minVenueRating: plan.minVenueRating,
    openNowOnly: plan.openNowOnly,
    status: plan.status,
    scheduledAt: plan.scheduledAt,
    inviteToken: plan.inviteToken,
    shareToken: plan.shareToken,
    groupSettings: { preset: plan.groupSettings.preset },
    selectedRecommendationId: plan.selectedRecommendationId,
    creatorName: plan.creatorName,
    demoProfile: plan.demoProfile,
    rankingMode: plan.rankingMode,
  };
}

export const getByInvite = query({
  args: { inviteToken: v.string(), guestId: v.optional(v.string()) },
  returns: v.union(
    v.object({
      plan: planSummaryValidator,
      participants: v.array(
        v.object({
          _id: v.id("participants"),
          displayName: v.string(),
          isCreator: v.boolean(),
          hasOrigin: v.boolean(),
          originLabel: v.optional(v.string()),
          originDisplayName: v.optional(v.string()),
          originFormattedAddress: v.optional(v.string()),
          originVisibility: v.string(),
        }),
      ),
      viewerParticipantId: v.optional(v.id("participants")),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const plan = await getPlanByInviteToken(ctx, args.inviteToken);
    if (!plan) return null;

    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", plan._id))
      .collect();

    const viewerParticipantId = args.guestId
      ? participants.find((p) => p.guestId === args.guestId)?._id
      : undefined;

    return {
      plan: mapPlan({ ...plan, shareToken: undefined }),
      participants: participants.map((p) => ({
        _id: p._id,
        displayName: p.displayName,
        isCreator: p.isCreator,
        hasOrigin: !!p.origin,
        originLabel: p._id === viewerParticipantId ? p.originFormattedAddress ?? p.originLabel ?? p.origin?.label : undefined,
        originDisplayName: p._id === viewerParticipantId ? p.originDisplayName : undefined,
        originFormattedAddress:
          p._id === viewerParticipantId ? p.originFormattedAddress ?? p.originLabel ?? p.origin?.label : undefined,
        originVisibility: p.originVisibility,
      })),
      viewerParticipantId,
    };
  },
});

export const getById = query({
  args: {
    planId: v.id("plans"),
    guestId: v.optional(v.string()),
  },
  returns: v.union(
    v.object({
      plan: planSummaryValidator,
      participants: v.array(
        v.object({
          _id: v.id("participants"),
          displayName: v.string(),
          isCreator: v.boolean(),
          hasOrigin: v.boolean(),
          originLabel: v.optional(v.string()),
          originDisplayName: v.optional(v.string()),
          originFormattedAddress: v.optional(v.string()),
          originLat: v.optional(v.number()),
          originLng: v.optional(v.number()),
        }),
      ),
      viewerParticipantId: v.optional(v.id("participants")),
      lastRunError: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", plan._id))
      .collect();

    const viewer = args.guestId
      ? participants.find((p) => p.guestId === args.guestId)
      : undefined;
    if (!viewer) return null;

    const lastRun = await ctx.db
      .query("recommendationRuns")
      .withIndex("by_plan", (q) => q.eq("planId", plan._id))
      .order("desc")
      .first();

    return {
      plan: mapPlan({ ...plan, shareToken: viewer.isCreator ? plan.shareToken : undefined }),
      participants: participants.map((p) => {
        const visible = canViewTripOrigin(plan, viewer, p);
        return {
          _id: p._id,
          displayName: p.displayName,
          isCreator: p.isCreator,
          hasOrigin: !!p.origin,
          originLabel: visible ? p.originFormattedAddress ?? p.originLabel ?? p.origin?.label : undefined,
          originDisplayName: visible ? p.originDisplayName : undefined,
          originFormattedAddress: visible ? p.originFormattedAddress ?? p.originLabel ?? p.origin?.label : undefined,
          originLat: visible ? p.originLat ?? p.origin?.lat : undefined,
          originLng: visible ? p.originLng ?? p.origin?.lng : undefined,
        };
      }),
      viewerParticipantId: viewer?._id,
      lastRunError: lastRun?.status === "failed" ? lastRun.errorMessage ?? lastRun.error : undefined,
    };
  },
});

export const updatePreset = mutation({
  args: {
    planId: v.id("plans"),
    preset: presetValidator,
    guestId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    const participant = await ctx.db
      .query("participants")
      .withIndex("by_plan_and_guest", (q) =>
        q.eq("planId", args.planId).eq("guestId", args.guestId),
      )
      .unique();
    if (!participant?.isCreator) throw new Error("Only creator can change preset");

    await ctx.db.patch(args.planId, {
      groupSettings: { ...plan.groupSettings, preset: args.preset },
      updatedAt: Date.now(),
      version: plan.version + 1,
    });

    // Re-score existing recommendations without refetching provider data
    const recs = await ctx.db
      .query("recommendations")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId))
      .collect();

    for (const rec of recs) {
      const routeOpts = await ctx.db
        .query("routeOptions")
        .withIndex("by_recommendation", (q) => q.eq("recommendationId", rec._id))
        .collect();

      const routeInputs = routeOpts.map((r) => ({
        durationMinutes: Math.round(r.totalDurationSec / 60),
        distanceMeters: r.distanceMeters ?? 0,
        fareMinInr: r.totalCostEstimateMinInr ?? r.totalCostEstimateInr,
        fareMaxInr: r.totalCostEstimateMaxInr ?? r.totalCostEstimateInr,
        walkingMinutes: Math.round(r.walkingSec / 60),
        transfers: r.transfers,
        usesTransit: r.primaryTravelMode === "TRANSIT",
        dataSource: (r.dataSource ?? "live") as "live" | "estimated" | "mock" | "unavailable",
      }));

      const { planScore, breakdown } = rescoreFromCached(
        routeInputs,
        {
          rating: rec.venueRating,
          userRatingCount: rec.userRatingCount,
          priceLevel: rec.priceLevel,
          openNow: rec.openNow,
          name: rec.venueName,
        },
        args.preset as Preset,
      );

      await ctx.db.patch(rec._id, { planScore, scoreBreakdown: breakdown });
    }

    return null;
  },
});

export const requestRecommendations = mutation({
  args: { planId: v.id("plans"), guestId: v.string() },
  returns: v.id("recommendationRuns"),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    if (!await getParticipantForGuest(ctx, args.planId, args.guestId)) throw new Error("Join this meetup before finding venues.");
    if (plan.status === "locked") throw new Error("This plan is locked");
    if (plan.status === "computing") {
      const active = await ctx.db.query("recommendationRuns")
        .withIndex("by_plan", (q) => q.eq("planId", args.planId)).order("desc").first();
      if (active?.status === "running") return active._id;
      throw new Error("The plan is already being calculated");
    }
    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId))
      .collect();

    const withOrigin = participants.filter((p) => p.origin);
    if (withOrigin.length < 2) {
      throw new Error("At least 2 participants need a starting location");
    }
    validateMeetupArea(withOrigin.map((person) => person.origin), plan.forceMockRoutes);

    const now = Date.now();
    await ctx.db.patch(args.planId, {
      status: "computing",
      recommendationRequestedAt: now,
      updatedAt: now,
      version: plan.version + 1,
    });

    return await queueRecommendations(ctx, args.planId, plan.groupSettings.preset, now);
  },
});

export const lockPlan = mutation({
  args: {
    planId: v.id("plans"),
    recommendationId: v.id("recommendations"),
    guestId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const plan = await requirePlan(ctx, args.planId);
    const participant = await ctx.db
      .query("participants")
      .withIndex("by_plan_and_guest", (q) =>
        q.eq("planId", args.planId).eq("guestId", args.guestId),
      )
      .unique();
    if (!participant?.isCreator) throw new Error("Only the organizer can lock the meetup.");
    if (plan.status === "locked" && plan.selectedRecommendationId === args.recommendationId) return null;
    if (plan.status !== "ready") throw new Error("This meetup is no longer editable.");
    const recommendation = await ctx.db.get(args.recommendationId);
    if (recommendation?.planId !== args.planId) throw new Error("This venue is no longer available.");

    await ctx.db.patch(args.planId, {
      status: "locked",
      selectedRecommendationId: args.recommendationId,
      updatedAt: Date.now(),
      version: plan.version + 1,
    });
    return null;
  },
});

export const getPlanInternal = internalQuery({
  args: { planId: v.id("plans") },
  returns: v.union(
    v.object({
      _id: v.id("plans"),
      mode: v.string(),
      activityType: v.string(),
      activityCategory: v.optional(v.string()),
      activityQuery: v.optional(v.string()),
      searchRadiusMeters: v.optional(v.number()),
      minVenueRating: v.optional(v.number()),
      openNowOnly: v.optional(v.boolean()),
      scheduledAt: v.number(),
      groupSettings: v.object({ preset: v.string() }),
      demoProfile: v.optional(v.literal("dinner_minmax")),
      forceMockRoutes: v.optional(v.boolean()),
      rankingMode: v.optional(
        v.union(v.literal("minmax"), v.literal("preset")),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const plan = await ctx.db.get(args.planId);
    if (!plan) return null;
    return {
      _id: plan._id,
      mode: plan.mode,
      activityType: plan.activityType,
      activityCategory: plan.activityCategory,
      activityQuery: plan.activityQuery,
      searchRadiusMeters: plan.searchRadiusMeters,
      minVenueRating: plan.minVenueRating,
      openNowOnly: plan.openNowOnly,
      scheduledAt: plan.scheduledAt,
      groupSettings: { preset: plan.groupSettings.preset },
      demoProfile: plan.demoProfile,
      forceMockRoutes: plan.forceMockRoutes,
      rankingMode: plan.rankingMode,
    };
  },
});

/** Public read-only results view — approximate areas only, no exact origins. */
export const getByShareToken = query({
  args: { shareToken: v.string() },
  returns: v.union(
    v.object({
      plan: v.object({
        _id: v.id("plans"),
        activityType: v.string(),
        activityDetail: v.optional(v.string()),
        status: v.string(),
        scheduledAt: v.number(),
        creatorName: v.string(),
        dataSourceHint: v.optional(v.string()),
      }),
      participants: v.array(
        v.object({
          _id: v.id("participants"),
          displayName: v.string(),
          areaLabel: v.optional(v.string()),
          hasOrigin: v.boolean(),
          isCreator: v.boolean(),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const plan = await ctx.db
      .query("plans")
      .withIndex("by_share_token", (q) => q.eq("shareToken", args.shareToken))
      .unique();
    if (!plan) return null;

    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", plan._id))
      .collect();

    return {
      plan: {
        _id: plan._id,
        activityType: plan.activityType,
        activityDetail: plan.activityDetail,
        status: plan.status,
        scheduledAt: plan.scheduledAt,
        creatorName: plan.creatorName,
        dataSourceHint: plan.forceMockRoutes
          ? "mock"
          : plan.demoProfile
            ? "demo"
            : undefined,
      },
      participants: participants.map((p) => ({
        _id: p._id,
        displayName: p.displayName,
        areaLabel: p.originPlaceId && p.originFormattedAddress
          ? p.originFormattedAddress.split(",").slice(1).slice(-2).join(",").trim() || undefined
          : undefined,
        hasOrigin: !!p.origin,
        isCreator: p.isCreator,
      })),
    };
  },
});
