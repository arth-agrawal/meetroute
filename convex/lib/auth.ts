import { QueryCtx, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

export function canViewTripOrigin(
  plan: Pick<Doc<"plans">, "_id" | "inviteToken">,
  viewer: Doc<"participants"> | undefined | null,
  person: Doc<"participants"> | undefined | null,
) {
  if (!viewer || !person || viewer.planId !== plan._id || person.planId !== plan._id) return false;
  return viewer._id === person._id || person.originVisibility === "exact" ||
    (viewer.isCreator && (!person.guestId ||
      person.guestId.startsWith(`organizer-${plan.inviteToken}-`) ||
      person.guestId.startsWith(`demo-${plan.inviteToken}-`)));
}

export async function getPlanByInviteToken(
  ctx: QueryCtx | MutationCtx,
  inviteToken: string,
) {
  return await ctx.db
    .query("plans")
    .withIndex("by_invite_token", (q) => q.eq("inviteToken", inviteToken))
    .unique();
}

export async function requirePlan(
  ctx: QueryCtx | MutationCtx,
  planId: Id<"plans">,
) {
  const plan = await ctx.db.get(planId);
  if (!plan) throw new Error("Plan not found");
  return plan;
}

export async function getParticipantForGuest(
  ctx: QueryCtx | MutationCtx,
  planId: Id<"plans">,
  guestId: string,
) {
  return await ctx.db
    .query("participants")
    .withIndex("by_plan_and_guest", (q) =>
      q.eq("planId", planId).eq("guestId", guestId),
    )
    .unique();
}
