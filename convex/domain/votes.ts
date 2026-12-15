import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { requirePlan } from "../lib/auth";

export const cast = mutation({
  args: {
    planId: v.id("plans"),
    participantId: v.id("participants"),
    recommendationId: v.id("recommendations"),
    guestId: v.string(),
    comment: v.optional(v.string()),
    withdraw: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const participant = await ctx.db.get(args.participantId);
    if (!participant || participant.guestId !== args.guestId || participant.planId !== args.planId) {
      throw new Error("Invalid participant");
    }
    const plan = await requirePlan(ctx, args.planId);
    if (plan.status !== "ready") throw new Error("Voting is closed.");
    const recommendation = await ctx.db.get(args.recommendationId);
    if (recommendation?.planId !== args.planId) throw new Error("This venue is no longer available.");

    const existing = await ctx.db
      .query("votes")
      .withIndex("by_participant", (q) => q.eq("participantId", args.participantId))
      .take(100);
    for (const vote of existing) {
      if (vote.planId === args.planId && (!args.withdraw || vote.recommendationId === args.recommendationId)) {
        await ctx.db.delete(vote._id);
      }
    }
    if (args.withdraw) return null;

    await ctx.db.insert("votes", {
      planId: args.planId,
      participantId: args.participantId,
      recommendationId: args.recommendationId,
      createdAt: Date.now(),
      comment: args.comment,
    });
    return null;
  },
});

export const summary = query({
  args: { planId: v.id("plans"), guestId: v.optional(v.string()) },
  returns: v.array(
    v.object({
      recommendationId: v.id("recommendations"),
      voteCount: v.number(),
      yours: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    await requirePlan(ctx, args.planId);
    const guestId = args.guestId;
    const viewer = guestId ? await ctx.db.query("participants").withIndex("by_plan_and_guest", (q) =>
      q.eq("planId", args.planId).eq("guestId", guestId),
    ).unique() : null;
    const votes = await ctx.db
      .query("votes")
      .withIndex("by_plan", (q) => q.eq("planId", args.planId))
      .take(100);

    const counts = new Map<string, number>();
    const yourVote = votes.find((vote) => vote.participantId === viewer?._id);
    for (const vote of votes) {
      const key = vote.recommendationId;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return Array.from(counts.entries()).map(([recommendationId, voteCount]) => ({
      recommendationId: recommendationId as typeof votes[0]["recommendationId"],
      voteCount,
      yours: yourVote?.recommendationId === recommendationId,
    }));
  },
});
