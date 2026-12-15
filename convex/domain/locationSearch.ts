import { v } from "convex/values";
import { internal } from "../_generated/api";
import { action } from "../_generated/server";
import { getConfig } from "../lib/config";
import { searchStartingPoints } from "../providers/google/places";
import { validCoordinates } from "../lib/planningLimits";

export const search = action({
  args: { text: v.string(), near: v.optional(v.object({ lat: v.number(), lng: v.number() })) },
  returns: v.array(v.object({
    lat: v.number(),
    lng: v.number(),
    label: v.string(),
    displayName: v.string(),
    formattedAddress: v.optional(v.string()),
    placeId: v.string(),
  })),
  handler: async (ctx, { text, near }) => {
    const query = text.trim();
    if (query.length < 3 || query.length > 120) return [];
    const key = getConfig().googleMapsServerKey;
    if (!key) throw new Error("Address search is unavailable. You can still enter coordinates or choose a map pin.");
    const allowed: boolean = await ctx.runMutation(internal.orchestration.internal.reservePlaceSearch, {});
    if (!allowed) throw new Error("Another search is running. Try again in a moment.");
    try {
      const places = await searchStartingPoints(key, query, near && validCoordinates(near) ? near : undefined);
      return places.filter(validCoordinates).map((place) => ({
        lat: place.lat,
        lng: place.lng,
        label: place.formattedAddress ?? place.name,
        displayName: place.name,
        formattedAddress: place.formattedAddress,
        placeId: place.providerPlaceId,
      }));
    } catch {
      throw new Error("Address search is unavailable right now. You can still enter coordinates or choose a map pin.");
    }
  },
});
