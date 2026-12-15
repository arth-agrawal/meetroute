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

export function buildOlaBookingUrl(
  config: AppConfig,
  ctx: MobilityContext,
): string | undefined {
  const template = config.olaDeeplinkTemplate;
  if (!template || !isValidDeeplinkTemplate(template)) return undefined;
  return template
    .replace("{pickup_lat}", String(ctx.origin.lat))
    .replace("{pickup_lng}", String(ctx.origin.lng))
    .replace("{dropoff_lat}", String(ctx.destination.lat))
    .replace("{dropoff_lng}", String(ctx.destination.lng))
    .replace("{pickup_label}", encodeURIComponent(ctx.originLabel ?? ""))
    .replace("{dropoff_label}", encodeURIComponent(ctx.destinationLabel ?? ""));
}

export function buildOlaMobilityOptions(
  config: AppConfig,
  ctx: MobilityContext,
): MobilityOption[] {
  const fetchedAt = Date.now();
  const distanceKm = ctx.distanceMeters / 1000;
  const durationMinutes = Math.round(ctx.durationSeconds / 60);
  const autoEstimate = estimateFare({
    distanceMeters: ctx.distanceMeters,
    durationSeconds: ctx.durationSeconds,
    mode: "auto",
  });

  const hasLiveCreds =
    config.olaEnableLiveEstimates &&
    config.olaApiBaseUrl &&
    (config.olaAppToken || config.olaPartnerToken);

  const bookingUrl = buildOlaBookingUrl(config, ctx);

  return [
    {
      provider: "ola",
      label: "Ola",
      mode: "auto",
      durationMinutes,
      distanceKm: Math.round(distanceKm * 10) / 10,
      fareMinInr: autoEstimate.fareMinInr,
      fareMaxInr: autoEstimate.fareMaxInr,
      fareType: hasLiveCreds ? "estimated" : "estimated",
      bookingUrl,
      bookingUrlType: bookingUrl ? "configured_template" : undefined,
      sourceFetchedAt: fetchedAt,
      note: hasLiveCreds
        ? "Estimated fare. Live Ola API credentials detected but estimate endpoint not yet wired."
        : bookingUrl
          ? "Estimated fare. Confirm final price in Ola."
          : "Estimated fare. Live Ola integration requires partner credentials.",
      dataSource: hasLiveCreds ? "estimated" : "estimated",
    },
  ];
}
