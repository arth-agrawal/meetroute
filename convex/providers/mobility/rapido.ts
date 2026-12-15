import type { AppConfig } from "../../lib/config";
import type { MobilityContext, MobilityOption } from "./types";
import { estimateFare } from "./estimates";

function isValidDeeplinkTemplate(template: string): boolean {
  return (
    template.includes("{pickup_lat}") &&
    template.includes("{pickup_lng}") &&
    template.includes("{dropoff_lat}") &&
    template.includes("{dropoff_lng}")
  );
}

export function buildRapidoBookingUrl(
  config: AppConfig,
  ctx: MobilityContext,
): string | undefined {
  const template = config.rapidoDeeplinkTemplate;
  if (!template || !isValidDeeplinkTemplate(template)) return undefined;
  return template
    .replace("{pickup_lat}", String(ctx.origin.lat))
    .replace("{pickup_lng}", String(ctx.origin.lng))
    .replace("{dropoff_lat}", String(ctx.destination.lat))
    .replace("{dropoff_lng}", String(ctx.destination.lng));
}

export function buildRapidoMobilityOptions(
  config: AppConfig,
  ctx: MobilityContext,
): MobilityOption[] {
  const fetchedAt = Date.now();
  const distanceKm = ctx.distanceMeters / 1000;
  const durationMinutes = Math.round(ctx.durationSeconds / 60);
  const bikeEstimate = estimateFare({
    distanceMeters: ctx.distanceMeters,
    durationSeconds: ctx.durationSeconds,
    mode: "bike_taxi",
  });

  const hasLiveCreds =
    config.rapidoEnableLiveEstimates &&
    config.rapidoApiBaseUrl &&
    config.rapidoPartnerToken;

  const bookingUrl = buildRapidoBookingUrl(config, ctx);

  return [
    {
      provider: "rapido",
      label: "Rapido",
      mode: "bike_taxi",
      durationMinutes,
      distanceKm: Math.round(distanceKm * 10) / 10,
      fareMinInr: bikeEstimate.fareMinInr,
      fareMaxInr: bikeEstimate.fareMaxInr,
      fareType: "estimated",
      bookingUrl,
      bookingUrlType: bookingUrl ? "configured_template" : undefined,
      sourceFetchedAt: fetchedAt,
      note: hasLiveCreds
        ? "Estimated fare. Live Rapido API credentials detected but estimate endpoint not yet wired."
        : bookingUrl
          ? "Estimated fare. Confirm final price in Rapido."
          : "Estimated fare. Live Rapido integration requires partner access.",
      dataSource: hasLiveCreds ? "estimated" : "estimated",
    },
  ];
}
