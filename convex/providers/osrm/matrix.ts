import type { NormalizedRoute } from "../google/types";

const PROFILES = { DRIVE: "car", WALK: "foot", BICYCLE: "bike" } as const;
type RoadMode = keyof typeof PROFILES;
type Point = { key: string; lat: number; lng: number };

export const ROAD_MODES: RoadMode[] = ["DRIVE", "WALK"];

export async function computeRoadPath(
  baseUrl: string, origin: Omit<Point, "key">, destination: Omit<Point, "key">, travelMode: string,
) {
  const mode = ROAD_MODES.find((option) => option === travelMode);
  if (!mode) return null;
  const points = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const url = `${baseUrl.replace(/\/$/, "")}/routed-${PROFILES[mode]}/route/v1/driving/${points}?overview=simplified&geometries=polyline`;
  const response = await fetch(url, { headers: { "User-Agent": "MeetRoute/1.0 (meetup planner)" } });
  if (!response.ok) return null;
  const result = await response.json() as { code?: string; routes?: { geometry?: string }[] };
  return result.code === "Ok" ? result.routes?.[0]?.geometry ?? null : null;
}

export async function computeRoadMatrix(
  baseUrl: string,
  { origins, destinations, travelMode }: { origins: Point[]; destinations: Point[]; travelMode: RoadMode },
) {
  const coordinates = [...origins, ...destinations].map(({ lat, lng }) => `${lng},${lat}`).join(";");
  const query = new URLSearchParams({
    sources: origins.map((_, index) => index).join(";"),
    destinations: destinations.map((_, index) => origins.length + index).join(";"),
    annotations: "duration,distance",
  });
  const url = `${baseUrl.replace(/\/$/, "")}/routed-${PROFILES[travelMode]}/table/v1/driving/${coordinates}?${query}`;
  const response = await fetch(url, { headers: { "User-Agent": "MeetRoute/1.0 (meetup planner)" } });
  if (!response.ok) throw new Error(`OpenStreetMap routing returned ${response.status}.`);
  const result = await response.json() as {
    code?: string;
    durations?: (number | null)[][];
    distances?: (number | null)[][];
  };
  if (result.code !== "Ok") throw new Error("OpenStreetMap routing could not calculate that matrix.");

  const routes: NormalizedRoute[] = [];
  const sourceFetchedAt = Date.now();
  origins.forEach((origin, i) => destinations.forEach((destination, j) => {
    const duration = result.durations?.[i]?.[j];
    if (duration == null || !Number.isFinite(duration) || duration < 0) return;
    routes.push({
      provider: "osrm",
      originKey: origin.key,
      destinationKey: destination.key,
      travelMode,
      durationSeconds: Math.round(duration),
      distanceMeters: Math.round(result.distances?.[i]?.[j] ?? 0),
      sourceFetchedAt,
    });
  }));
  return routes;
}
