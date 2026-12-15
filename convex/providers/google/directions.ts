import type { NormalizedRoute, TravelMode } from "./types";

const FIELD_MASK = [
  "routes.duration",
  "routes.distanceMeters",
  "routes.polyline.encodedPolyline",
  "routes.legs.steps.travelMode",
  "routes.legs.steps.staticDuration",
  "routes.legs.steps.polyline.encodedPolyline",
  "routes.legs.steps.transitDetails",
  "routes.legs.steps.navigationInstruction",
].join(",");

type ComputeRoutesResponse = {
  routes?: Array<{
    duration?: string;
    distanceMeters?: number;
    polyline?: { encodedPolyline?: string };
    legs?: Array<{
      steps?: Array<{
        travelMode?: string;
        staticDuration?: string;
        polyline?: { encodedPolyline?: string };
        navigationInstruction?: { instructions?: string };
        transitDetails?: {
          stopDetails?: {
            arrivalStop?: { name?: string };
            departureStop?: { name?: string };
          };
          transitLine?: {
            nameShort?: string;
            name?: string;
            vehicle?: { type?: string; name?: { text?: string } };
          };
          headsign?: string;
        };
      }>;
    }>;
  }>;
};

function parseDurationSeconds(duration?: string): number {
  if (!duration) return 0;
  const match = duration.match(/^(\d+)s$/);
  return match ? parseInt(match[1], 10) : 0;
}

export type DirectionsRequest = {
  origin: { lat: number; lng: number; key: string };
  destination: { lat: number; lng: number; key: string };
  travelMode: TravelMode;
  /** RFC3339 — used for TRANSIT arrival targeting meetup time. */
  arrivalTime?: string;
  departureTime?: string;
};

/**
 * Fetch a single detailed route with encoded polyline + transit legs.
 * Used after the matrix shortlist so we only pay for a few geometries.
 */
export async function computeDetailedRoute(
  apiKey: string,
  request: DirectionsRequest,
): Promise<NormalizedRoute | null> {
  const body: Record<string, unknown> = {
    origin: {
      location: {
        latLng: {
          latitude: request.origin.lat,
          longitude: request.origin.lng,
        },
      },
    },
    destination: {
      location: {
        latLng: {
          latitude: request.destination.lat,
          longitude: request.destination.lng,
        },
      },
    },
    travelMode: request.travelMode,
    polylineQuality: "OVERVIEW",
    languageCode: "en-IN",
    regionCode: "IN",
  };

  if (request.travelMode === "DRIVE") {
    body.routingPreference = "TRAFFIC_AWARE";
  }

  if (request.travelMode === "TRANSIT") {
    if (request.arrivalTime) body.arrivalTime = request.arrivalTime;
    else if (request.departureTime) body.departureTime = request.departureTime;
  } else if (request.departureTime) {
    body.departureTime = request.departureTime;
  }

  const res = await fetch(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify(body),
    },
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Google Directions error ${res.status}: ${text.slice(0, 300)}`,
    );
  }

  const json = (await res.json()) as ComputeRoutesResponse;
  const route = json.routes?.[0];
  if (!route) return null;

  const transitLegs: NormalizedRoute["transitLegs"] = [];
  let transfers = 0;
  for (const leg of route.legs ?? []) {
    for (const step of leg.steps ?? []) {
      const mode = (step.travelMode ?? "WALK").toUpperCase();
      const durationSeconds = parseDurationSeconds(step.staticDuration);
      if (mode === "TRANSIT" && step.transitDetails) {
        transfers += 1;
        const line =
          step.transitDetails.transitLine?.nameShort ??
          step.transitDetails.transitLine?.name ??
          "Transit";
        const vehicle =
          step.transitDetails.transitLine?.vehicle?.type ??
          step.transitDetails.transitLine?.vehicle?.name?.text ??
          "BUS";
        const from =
          step.transitDetails.stopDetails?.departureStop?.name ?? "";
        const to = step.transitDetails.stopDetails?.arrivalStop?.name ?? "";
        transitLegs.push({
          mode: vehicle.includes("SUBWAY") || vehicle.includes("METRO")
            ? "metro"
            : vehicle.toLowerCase().includes("bus")
              ? "bus"
              : "transit",
          description: `${line}${from && to ? `: ${from} → ${to}` : ""}`,
          durationSeconds,
        });
      } else if (mode === "WALK") {
        transitLegs.push({
          mode: "walk",
          description:
            step.navigationInstruction?.instructions ?? "Walk",
          durationSeconds,
        });
      }
    }
  }

  // transfers counted as transit boardings - 1 if any
  if (transfers > 0) transfers = Math.max(0, transfers - 1);

  return {
    provider: "google",
    originKey: request.origin.key,
    destinationKey: request.destination.key,
    travelMode: request.travelMode,
    durationSeconds: parseDurationSeconds(route.duration),
    distanceMeters: route.distanceMeters ?? 0,
    encodedPolyline: route.polyline?.encodedPolyline,
    transitLegs: transitLegs.length > 0 ? transitLegs : undefined,
    transfers,
    sourceFetchedAt: Date.now(),
  };
}
