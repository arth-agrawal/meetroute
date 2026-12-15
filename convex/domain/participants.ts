import { ConvexError, v, type Infer } from "convex/values";
import { mutation, internalQuery, type MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { requirePlan, getPlanByInviteToken } from "../lib/auth";
import { originInputValidator, tripLimitFields, visibilityValidator } from "../lib/validators";
import { toGeohash } from "../lib/geohash";
import { MAX_GROUP_SIZE, normalizePersonName, validateMeetupArea, validateTripLimits } from "../lib/planningLimits";

type TripSettings = {
  origin?: Infer<typeof originInputValidator>;
  visibility?: Infer<typeof visibilityValidator>;
  preferredModes?: string[];
  allowedModes?: string[];
  maxBudgetInr?: number;
  maxMinutes?: number;
};

function locationFields(args: TripSettings, participant?: Doc<"participants">) {
  if (!args.origin) return {};
  const origin = args.origin;
  const label = origin.formattedAddress ?? origin.label ?? origin.displayName;
  validateTripLimits(args);
  return {
    origin: {
      lat: origin.lat,
      lng: origin.lng,
      geohash: toGeohash(origin.lat, origin.lng),
      label,
      placeId: origin.placeId,
      precision: origin.precision ?? "exact",
    },
    originPlaceId: origin.placeId,
    originLabel: label,
    originDisplayName: origin.displayName ?? origin.label,
    originFormattedAddress: origin.formattedAddress,
    originLat: origin.lat,
    originLng: origin.lng,
    originVisibility: args.visibility ?? participant?.originVisibility ?? "algorithm_only" as const,
    travelConstraints: {
      ...participant?.travelConstraints,
      preferredModes: args.preferredModes ?? participant?.travelConstraints?.preferredModes,
      allowedModes: args.allowedModes ?? participant?.travelConstraints?.allowedModes,
      maxBudgetInr: args.allowedModes ? args.maxBudgetInr : participant?.travelConstraints?.maxBudgetInr,
      maxMinutes: args.allowedModes ? args.maxMinutes : participant?.travelConstraints?.maxMinutes,
    },
  };
}

function getPeople(ctx: MutationCtx, plan: Doc<"plans">) {
  return ctx.db.query("participants").withIndex("by_plan", (q) => q.eq("planId", plan._id))
    .take(MAX_GROUP_SIZE + 1);
}

function requireOpenPlan(plan: Doc<"plans">) {
  if (plan.status === "locked") throw new ConvexError("This meetup is locked.");
  if (plan.status === "computing") throw new ConvexError("Wait for the current venue search to finish, then try again.");
}

async function updatePlanAfterLocationChange(ctx: MutationCtx, plan: Doc<"plans">) {
  await ctx.db.patch(plan._id, {
    status: "collecting",
    updatedAt: Date.now(),
    version: plan.version + 1,
  });
}

export const join = mutation({
  args: {
    inviteToken: v.string(),
    displayName: v.string(),
    guestId: v.string(),
    origin: v.optional(originInputValidator),
    ...tripLimitFields,
  },
  returns: v.object({
    planId: v.id("plans"),
    participantId: v.id("participants"),
  }),
  handler: async (ctx, args) => {
    const plan = await getPlanByInviteToken(ctx, args.inviteToken);
    if (!plan) throw new ConvexError("This invite link is invalid.");
    requireOpenPlan(plan);
    const displayName = normalizePersonName(args.displayName);
    const people = await getPeople(ctx, plan);
    const existing = people.find((person) => person.guestId === args.guestId);
    const openSlot = people.find((person) => !person.guestId && !person.isCreator && !person.origin);
    const slot = existing ?? openSlot;

    if (args.origin) {
      validateMeetupArea([...people.filter((person) => person._id !== slot?._id).map((person) => person.origin), args.origin], plan.forceMockRoutes);
    }

    const fields = { displayName, guestId: args.guestId, ...locationFields(args, slot) };
    if (slot) {
      await ctx.db.patch(slot._id, fields);
    } else if (people.length >= MAX_GROUP_SIZE) {
      throw new ConvexError(`This meetup is limited to ${MAX_GROUP_SIZE} people.`);
    }
    const participantId = slot?._id ?? await ctx.db.insert("participants", {
      planId: plan._id,
      originVisibility: "algorithm_only",
      ...fields,
      isCreator: false,
      joinedAt: Date.now(),
    });
    if (args.origin || !existing) await updatePlanAfterLocationChange(ctx, plan);
    if (existing?.isCreator) await ctx.db.patch(plan._id, { creatorName: displayName });
    return { planId: plan._id, participantId };
  },
});

export const setOrigin = mutation({
  args: {
    participantId: v.id("participants"),
    origin: originInputValidator,
    visibility: v.optional(visibilityValidator),
    preferredModes: v.optional(v.array(v.string())),
    ...tripLimitFields,
    guestId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const participant = await ctx.db.get(args.participantId);
    if (!participant || participant.guestId !== args.guestId) {
      throw new Error("You can only update your own location.");
    }
    const plan = await requirePlan(ctx, participant.planId);
    requireOpenPlan(plan);
    const people = await getPeople(ctx, plan);
    validateMeetupArea([...people.filter((person) => person._id !== participant._id).map((person) => person.origin), args.origin], plan.forceMockRoutes);
    await ctx.db.patch(args.participantId, locationFields(args, participant));
    await updatePlanAfterLocationChange(ctx, plan);
    return null;
  },
});

export const rename = mutation({
  args: { participantId: v.id("participants"), guestId: v.string(), displayName: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const participant = await ctx.db.get(args.participantId);
    if (!participant || participant.guestId !== args.guestId) throw new Error("You can only edit your own name.");
    const plan = await requirePlan(ctx, participant.planId);
    if (plan.status === "locked") throw new Error("This meetup is locked.");
    const displayName = normalizePersonName(args.displayName);
    if (displayName === participant.displayName) return null;
    await ctx.db.patch(participant._id, { displayName });
    await ctx.db.patch(plan._id, {
      ...(participant.isCreator && { creatorName: displayName }),
      updatedAt: Date.now(),
      version: plan.version + 1,
    });
    return null;
  },
});

export const listWithOriginsInternal = internalQuery({
  args: { planId: v.id("plans") },
  returns: v.array(
    v.object({
      _id: v.id("participants"),
      displayName: v.string(),
      origin: v.optional(
        v.object({
          lat: v.number(),
          lng: v.number(),
          geohash: v.string(),
          label: v.optional(v.string()),
          precision: v.string(),
        }),
      ),
      travelConstraints: v.optional(
        v.object({
          preferMetro: v.optional(v.boolean()),
          preferredModes: v.optional(v.array(v.string())),
          ...tripLimitFields,
          maxWalkingMinutes: v.optional(v.number()),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const participants = await ctx.db
      .query("participants")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId))
      .collect();
    return participants.map((p) => ({
      _id: p._id,
      displayName: p.displayName,
      origin: p.origin
        ? {
            lat: p.origin.lat,
            lng: p.origin.lng,
            geohash: p.origin.geohash,
            label: p.origin.label,
            precision: p.origin.precision,
          }
        : undefined,
      travelConstraints: p.travelConstraints
        ? {
            preferMetro: p.travelConstraints.preferMetro,
            preferredModes: p.travelConstraints.preferredModes,
            maxMinutes: p.travelConstraints.maxMinutes,
            maxBudgetInr: p.travelConstraints.maxBudgetInr,
            allowedModes: p.travelConstraints.allowedModes,
            maxWalkingMinutes: p.travelConstraints.maxWalkingMinutes,
          }
        : undefined,
    }));
  },
});
