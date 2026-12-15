import { v } from "convex/values";
import { action, internalQuery } from "../_generated/server";
import { internal } from "../_generated/api";
import { canViewTripOrigin, getParticipantForGuest } from "../lib/auth";
import { getConfig } from "../lib/config";
import { computeDetailedRoute } from "../providers/google/directions";
import { computeRoadPath } from "../providers/osrm/matrix";
import { validCoordinates, MEETUP_MODES, meetupModeExclusion } from "../lib/planningLimits";

const args = {
  planId: v.id("plans"),
  recommendationId: v.id("recommendations"),
  participantId: v.id("participants"),
  guestId: v.string(),
  mode: v.string(),
};

const point = v.object({ lat: v.number(), lng: v.number() });
const routeContext = v.object({
  origin: point, destination: point, scheduledAt: v.number(), source: v.string(),
  geometry: v.optional(v.string()),
});

export const read = internalQuery({
  args,
  returns: v.union(v.null(), routeContext),
  handler: async (ctx, params) => {
    const viewer = await getParticipantForGuest(ctx, params.planId, params.guestId);
    if (!viewer) return null;
    const person = await ctx.db.get(params.participantId);
    const plan = await ctx.db.get(params.planId);
    if (!plan || !person?.origin || !canViewTripOrigin(plan, viewer, person)) return null;
    const rec = await ctx.db.get(params.recommendationId);
    if (rec?.planId !== params.planId || !rec.venueSnapshotId) return null;
    const venue = await ctx.db.get(rec.venueSnapshotId);
    if (!venue || !validCoordinates(person.origin) || !validCoordinates(venue)) return null;
    const trips = await ctx.db.query("routeOptions").withIndex("by_recommendation", (q) =>
      q.eq("recommendationId", params.recommendationId),
    ).take(100);
    const trip = trips.find((item) => item.participantId === person._id);
    const option = trip?.travelComparison?.modes.find(({ mode }) => mode === params.mode);
    if (!option || option.excluded || option.source === "mock" || meetupModeExclusion(option.mode, option.durationSec)) return null;
    return {
      origin: { lat: person.origin.lat, lng: person.origin.lng },
      destination: { lat: venue.lat, lng: venue.lng },
      scheduledAt: plan.scheduledAt,
      source: option.source,
      geometry: trip?.primaryTravelMode === params.mode ? trip.encodedPolyline : undefined,
    };
  },
});

export const load = action({
  args,
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, params): Promise<string | null> => {
    const mode = MEETUP_MODES.find((candidate) => candidate === params.mode);
    if (!mode) return null;
    const trip = await ctx.runQuery(internal.domain.routeTrace.read, params);
    if (!trip) return null;
    if (trip.geometry) return trip.geometry;
    const config = getConfig();
    try {
      if (trip.source === "osrm" && config.osrmRoutingBaseUrl) {
        const slot = await ctx.runMutation(internal.orchestration.internal.reserveRoadRequest, {});
        if (slot === null) return null;
        const delay = slot - Date.now();
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
        return await computeRoadPath(config.osrmRoutingBaseUrl, trip.origin, trip.destination, mode);
      }
      if (trip.source === "google" && config.googleMapsServerKey) {
        const route = await computeDetailedRoute(config.googleMapsServerKey, {
          origin: { ...trip.origin, key: params.participantId },
          destination: { ...trip.destination, key: params.recommendationId },
          travelMode: mode,
          arrivalTime: mode === "TRANSIT" ? new Date(trip.scheduledAt).toISOString() : undefined,
        });
        return route?.encodedPolyline ?? null;
      }
    } catch {
      return null;
    }
    return null;
  },
});
