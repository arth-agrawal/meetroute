import type { NormalizedRoute, TravelMode } from "../google/types";

/** ORS Matrix profiles used by the MeetRoute dinner demo. */
export const ORS_PROFILES = {
  DRIVE: "driving-car",
  WALK: "foot-walking",
  BICYCLE: "cycling-regular",
} as const;

export type OrsTravelMode = keyof typeof ORS_PROFILES;

export const ORS_MATRIX_MODES: OrsTravelMode[] = ["DRIVE", "WALK"];

export type OrsMatrixRequest = {
  origins: Array<{ lat: number; lng: number; key: string }>;
  destinations: Array<{ lat: number; lng: number; key: string }>;
  travelMode: OrsTravelMode;
};

export type OrsMatrixResult = {
  routes: NormalizedRoute[];
  elementCount: number;
  failedCount: number;
  provider: "openrouteservice";
};

/**
 * Fetch a travel-time matrix from openrouteservice.
 * Coordinates are sent as [lng, lat]. Null cells are treated as unavailable.
 */
export async function computeOrsRouteMatrix(
  apiKey: string,
  request: OrsMatrixRequest,
): Promise<OrsMatrixResult> {
  const profile = ORS_PROFILES[request.travelMode];
  const locations = [
    ...request.origins.map((o) => [o.lng, o.lat]),
    ...request.destinations.map((d) => [d.lng, d.lat]),
  ];
  const sources = request.origins.map((_, i) => String(i));
  const destinations = request.destinations.map((_, i) =>
    String(request.origins.length + i),
  );

  const res = await fetch(
    `https://api.openrouteservice.org/v2/matrix/${profile}/json`,
    {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        locations,
        sources,
        destinations,
        metrics: ["duration", "distance"],
        units: "m",
      }),
    },
  );

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `openrouteservice matrix failed (${res.status}): ${body.slice(0, 200) || res.statusText}`,
    );
  }

  const json = (await res.json()) as {
    durations?: Array<Array<number | null>>;
    distances?: Array<Array<number | null>>;
  };

  const durations = json.durations ?? [];
  const distances = json.distances ?? [];
  const fetchedAt = Date.now();
  const routes: NormalizedRoute[] = [];
  let failedCount = 0;
  let elementCount = 0;

  for (let oi = 0; oi < request.origins.length; oi++) {
    for (let di = 0; di < request.destinations.length; di++) {
      elementCount += 1;
      const durationSec = durations[oi]?.[di];
      const distanceMeters = distances[oi]?.[di];
      if (
        durationSec == null ||
        !Number.isFinite(durationSec) ||
        durationSec < 0
      ) {
        failedCount += 1;
        continue;
      }
      routes.push({
        provider: "openrouteservice",
        originKey: request.origins[oi].key,
        destinationKey: request.destinations[di].key,
        travelMode: request.travelMode as TravelMode,
        durationSeconds: Math.round(durationSec),
        distanceMeters: Math.round(
          distanceMeters != null && Number.isFinite(distanceMeters)
            ? distanceMeters
            : 0,
        ),
        condition: "ORS_ESTIMATE",
        sourceFetchedAt: fetchedAt,
      });
    }
  }

  return {
    routes,
    elementCount,
    failedCount,
    provider: "openrouteservice",
  };
}

export function pickOrsPrimaryRoute(
  routes: NormalizedRoute[],
  originKey: string,
  destinationKey: string,
  preferred: OrsTravelMode = "DRIVE",
): NormalizedRoute | null {
  const matching = routes.filter(
    (r) => r.originKey === originKey && r.destinationKey === destinationKey,
  );
  if (matching.length === 0) return null;
  const preferredHit = matching.find((r) => r.travelMode === preferred);
  if (preferredHit) return preferredHit;
  for (const mode of ORS_MATRIX_MODES) {
    const hit = matching.find((r) => r.travelMode === mode);
    if (hit) return hit;
  }
  return matching[0] ?? null;
}
