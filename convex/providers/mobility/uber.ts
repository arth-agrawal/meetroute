import type { AppConfig } from "../../lib/config";
import type { MobilityContext, MobilityOption } from "./types";
import { estimateFare } from "./estimates";

/** Official Uber deep link — requires UBER_CLIENT_ID. */
export function buildUberDeepLink(
  clientId: string,
  ctx: MobilityContext,
): string | undefined {
  if (!clientId) return undefined;
  const params = new URLSearchParams({
    client_id: clientId,
    action: "setPickup",
    pickup: "my_location",
    dropoff: ctx.destinationLabel ?? `${ctx.destination.lat},${ctx.destination.lng}`,
    dropoff_latitude: String(ctx.destination.lat),
    dropoff_longitude: String(ctx.destination.lng),
  });
  return `https://m.uber.com/ul/?${params.toString()}`;
}

export function buildUberMobilityOptions(
  config: AppConfig,
  ctx: MobilityContext,
): MobilityOption[] {
  const fetchedAt = Date.now();
  const distanceKm = ctx.distanceMeters / 1000;
  const durationMinutes = Math.round(ctx.durationSeconds / 60);
  const cabEstimate = estimateFare({
    distanceMeters: ctx.distanceMeters,
    durationSeconds: ctx.durationSeconds,
    mode: "cab",
  });

  const bookingUrl = buildUberDeepLink(config.uberClientId, ctx);

  if (config.uberEnableLiveEstimates && config.uberServerToken) {
    // Live estimates require authenticated Uber API — not implemented without credentials.
    // Fall through to estimated with note.
  }

  const option: MobilityOption = {
    provider: "uber",
    label: "Uber",
    mode: "cab",
    durationMinutes,
    distanceKm: Math.round(distanceKm * 10) / 10,
    fareMinInr: cabEstimate.fareMinInr,
    fareMaxInr: cabEstimate.fareMaxInr,
    fareType: "estimated",
    bookingUrl,
    bookingUrlType: bookingUrl ? "official_deeplink" : undefined,
    sourceFetchedAt: fetchedAt,
    note: bookingUrl
      ? "Estimated fare. Confirm final price in Uber."
      : "Uber deep link unavailable until UBER_CLIENT_ID is configured.",
    dataSource: bookingUrl ? "estimated" : "unavailable",
  };

  return [option];
}
