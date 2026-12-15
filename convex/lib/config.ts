/** Server-side feature flags and provider credentials (Convex env). */

export type RoutingProvider = "google" | "openrouteservice" | "mock";

export type AppConfig = {
  useMockProviderData: boolean;
  allowHeuristicRouteFallback: boolean;
  enableExperimentalMixedMode: boolean;
  /** Preferred routing stack. Mock flag still wins when true. */
  routingProvider: RoutingProvider;
  googleMapsServerKey: string;
  openRouteServiceApiKey: string;
  osrmRoutingBaseUrl: string;
  uberClientId: string;
  uberServerToken: string;
  uberEnableLiveEstimates: boolean;
  olaApiBaseUrl: string;
  olaAppToken: string;
  olaPartnerToken: string;
  olaDeeplinkTemplate: string;
  olaEnableLiveEstimates: boolean;
  rapidoApiBaseUrl: string;
  rapidoPartnerToken: string;
  rapidoDeeplinkTemplate: string;
  rapidoEnableLiveEstimates: boolean;
};

function resolveRoutingProvider(): RoutingProvider {
  const raw = (process.env.ROUTING_PROVIDER ?? "auto").toLowerCase();
  if (raw === "openrouteservice" || raw === "ors") return "openrouteservice";
  if (raw === "google") return "google";
  if (raw === "mock") return "mock";
  // auto: prefer ORS when key is present, else Google
  if (process.env.OPENROUTESERVICE_API_KEY) return "openrouteservice";
  return "google";
}

export function getConfig(): AppConfig {
  return {
    useMockProviderData: process.env.USE_MOCK_PROVIDER_DATA === "true",
    allowHeuristicRouteFallback:
      process.env.ALLOW_HEURISTIC_ROUTE_FALLBACK === "true",
    enableExperimentalMixedMode:
      process.env.ENABLE_EXPERIMENTAL_MIXED_MODE === "true",
    routingProvider: resolveRoutingProvider(),
    googleMapsServerKey: process.env.GOOGLE_MAPS_SERVER_KEY ?? "",
    openRouteServiceApiKey: process.env.OPENROUTESERVICE_API_KEY ?? "",
    osrmRoutingBaseUrl: process.env.OSRM_ROUTING_BASE_URL ?? "",
    uberClientId: process.env.UBER_CLIENT_ID ?? "",
    uberServerToken: process.env.UBER_SERVER_TOKEN ?? "",
    uberEnableLiveEstimates: process.env.UBER_ENABLE_LIVE_ESTIMATES === "true",
    olaApiBaseUrl: process.env.OLA_API_BASE_URL ?? "",
    olaAppToken: process.env.OLA_APP_TOKEN ?? "",
    olaPartnerToken: process.env.OLA_PARTNER_TOKEN ?? "",
    olaDeeplinkTemplate: process.env.OLA_DEEPLINK_TEMPLATE ?? "",
    olaEnableLiveEstimates: process.env.OLA_ENABLE_LIVE_ESTIMATES === "true",
    rapidoApiBaseUrl: process.env.RAPIDO_API_BASE_URL ?? "",
    rapidoPartnerToken: process.env.RAPIDO_PARTNER_TOKEN ?? "",
    rapidoDeeplinkTemplate: process.env.RAPIDO_DEEPLINK_TEMPLATE ?? "",
    rapidoEnableLiveEstimates:
      process.env.RAPIDO_ENABLE_LIVE_ESTIMATES === "true",
  };
}

/** Venue snapshot cache TTL (ms). */
export const VENUE_SNAPSHOT_TTL_MS = 45 * 60 * 1000;

/** Route cache TTL by mode (ms). */
export const ROUTE_CACHE_TTL: Record<string, number> = {
  DRIVE: 15 * 60 * 1000,
  TRANSIT: 30 * 60 * 1000,
  WALK: 45 * 60 * 1000,
  BICYCLE: 30 * 60 * 1000,
  TWO_WHEELER: 15 * 60 * 1000,
};

export const DEFAULT_SEARCH_RADIUS_METERS = 8000;
export const MAX_CANDIDATE_VENUES = 25;
export const MAX_MATRIX_ELEMENTS = 100;
