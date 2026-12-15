import type { NormalizedRoute, TravelMode } from "./types";
import { inrAmount, type Money } from "./money";
import { MEETUP_MODES } from "../../lib/planningLimits";

const ROUTE_MATRIX_FIELD_MASK =
  "originIndex,destinationIndex,duration,distanceMeters,status,condition,staticDuration";

type MatrixElement = {
  originIndex?: number;
  destinationIndex?: number;
  duration?: string;
  staticDuration?: string;
  distanceMeters?: number;
  status?: { code?: number } | "OK";
  condition?: string;
  travelAdvisory?: { transitFare?: Money };
};

function parseDurationSeconds(duration?: string): number | undefined {
  const match = duration?.match(/^(\d+(?:\.\d{1,9})?)s$/);
  return match ? Math.round(Number(match[1])) : undefined;
}

export type MatrixRequest = {
  origins: Array<{ lat: number; lng: number; key: string }>;
  destinations: Array<{ lat: number; lng: number; key: string }>;
  travelMode: TravelMode;
  departureTime?: string;
  /** TRANSIT only — meetup arrival targeting. */
  arrivalTime?: string;
};

export type MatrixResult = {
  routes: NormalizedRoute[];
  elementCount: number;
  failedCount: number;
};

export async function computeRouteMatrix(
  apiKey: string,
  request: MatrixRequest,
): Promise<MatrixResult> {
  const fetchedAt = Date.now();
  const origins = request.origins.map((o) => ({
    waypoint: {
      location: { latLng: { latitude: o.lat, longitude: o.lng } },
    },
  }));
  const destinations = request.destinations.map((d) => ({
    waypoint: {
      location: { latLng: { latitude: d.lat, longitude: d.lng } },
    },
  }));

  const body: Record<string, unknown> = {
    origins,
    destinations,
    travelMode: request.travelMode,
  };

  if (request.travelMode === "DRIVE") {
    body.routingPreference = "TRAFFIC_AWARE";
  }
  if (request.travelMode === "TRANSIT" && request.arrivalTime) {
    body.arrivalTime = request.arrivalTime;
  } else if (request.departureTime) {
    body.departureTime = request.departureTime;
  }

  const res = await fetch(
    "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": request.travelMode === "TRANSIT"
          ? `${ROUTE_MATRIX_FIELD_MASK},travelAdvisory.transitFare`
          : ROUTE_MATRIX_FIELD_MASK,
      },
      body: JSON.stringify(body),
    },
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `Google Routes API error ${res.status}: ${text.slice(0, 500)}`,
    );
  }

  const elements = (await res.json()) as MatrixElement[];
  const routes: NormalizedRoute[] = [];
  let failedCount = 0;

  for (const el of elements) {
    const oi = el.originIndex ?? 0;
    const di = el.destinationIndex ?? 0;
    const durationSeconds = parseDurationSeconds(el.duration);
    if ((typeof el.status === "object" && el.status.code) ||
      el.condition === "ROUTE_NOT_FOUND" || durationSeconds === undefined) {
      failedCount++;
      continue;
    }
    const origin = request.origins[oi];
    const dest = request.destinations[di];
    if (!origin || !dest) continue;

    routes.push({
      provider: "google",
      originKey: origin.key,
      destinationKey: dest.key,
      travelMode: request.travelMode,
      durationSeconds,
      distanceMeters: el.distanceMeters ?? 0,
      transitFareInr: inrAmount(el.travelAdvisory?.transitFare),
      staticDurationSeconds: parseDurationSeconds(el.staticDuration),
      condition: el.condition,
      sourceFetchedAt: fetchedAt,
    });
  }

  return {
    routes,
    elementCount: elements.length,
    failedCount,
  };
}

export function pickPrimaryRoute(
  routes: NormalizedRoute[],
  originKey: string,
  destinationKey: string,
  preferTransit: boolean,
): NormalizedRoute | null {
  const matching = routes.filter(
    (r) => r.originKey === originKey && r.destinationKey === destinationKey,
  );
  if (matching.length === 0) return null;

  if (preferTransit) {
    const transit = matching.find((r) => r.travelMode === "TRANSIT");
    if (transit) return transit;
  }

  const priority: TravelMode[] = [
    "DRIVE",
    "TWO_WHEELER",
    "TRANSIT",
    "BICYCLE",
    "WALK",
  ];
  for (const mode of priority) {
    const found = matching.find((r) => r.travelMode === mode);
    if (found && found.durationSeconds > 0) return found;
  }
  return matching[0] ?? null;
}

/**
 * Strict mode pick — never silently substitute another travel mode.
 * Returns null when the requested mode has no usable route.
 */
export function pickExactModeRoute(
  routes: NormalizedRoute[],
  originKey: string,
  destinationKey: string,
  travelMode: TravelMode,
): NormalizedRoute | null {
  const found = routes.find(
    (r) =>
      r.originKey === originKey &&
      r.destinationKey === destinationKey &&
      r.travelMode === travelMode &&
      r.durationSeconds > 0,
  );
  return found ?? null;
}

export const ROUTE_MATRIX_MODES: TravelMode[] = [...MEETUP_MODES];
