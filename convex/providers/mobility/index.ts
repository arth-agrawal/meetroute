import type { AppConfig } from "../../lib/config";
import type { MobilityContext, MobilityOption } from "./types";
import { buildUberMobilityOptions } from "./uber";
import { buildOlaMobilityOptions } from "./ola";
import { buildRapidoMobilityOptions } from "./rapido";

export function buildGoogleRouteMobilityOption(
  ctx: MobilityContext,
): MobilityOption {
  const fetchedAt = Date.now();
  const modeMap = {
    DRIVE: { provider: "google_drive" as const, label: "Drive", mode: "drive" as const },
    TRANSIT: { provider: "google_transit" as const, label: "Transit", mode: "transit" as const },
    WALK: { provider: "google_walk" as const, label: "Walk", mode: "walk" as const },
    TWO_WHEELER: { provider: "google_drive" as const, label: "Two-wheeler", mode: "drive" as const },
  };
  const m = modeMap[ctx.travelMode] ?? modeMap.DRIVE;
  const mapsUrl = buildGoogleMapsDirectionsUrl(ctx);

  return {
    provider: m.provider,
    label: m.label,
    mode: m.mode,
    durationMinutes: Math.round(ctx.durationSeconds / 60),
    distanceKm: Math.round((ctx.distanceMeters / 1000) * 10) / 10,
    fareType: "unavailable",
    bookingUrl: mapsUrl,
    bookingUrlType: "official_web",
    sourceFetchedAt: fetchedAt,
    note: "Live Google route duration and distance.",
    dataSource: "live",
  };
}

export function buildGoogleMapsDirectionsUrl(ctx: MobilityContext): string {
  const modeParam =
    ctx.travelMode === "TRANSIT"
      ? "transit"
      : ctx.travelMode === "WALK"
        ? "walking"
        : "driving";
  const params = new URLSearchParams({
    api: "1",
    origin: `${ctx.origin.lat},${ctx.origin.lng}`,
    destination: `${ctx.destination.lat},${ctx.destination.lng}`,
    travelmode: modeParam,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildAllMobilityOptions(
  config: AppConfig,
  ctx: MobilityContext,
): MobilityOption[] {
  const google = buildGoogleRouteMobilityOption(ctx);
  return [
    google,
    ...buildUberMobilityOptions(config, ctx),
    ...buildOlaMobilityOptions(config, ctx),
    ...buildRapidoMobilityOptions(config, ctx),
  ];
}

export * from "./types";
export * from "./estimates";
export * from "./uber";
export * from "./ola";
export * from "./rapido";
