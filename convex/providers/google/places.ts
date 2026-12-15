import type {
  NormalizedPlace,
  PlaceSearchParams,
} from "./types";
import { inrAmount, type Money } from "./money";
import { distanceKm as coordinateDistanceKm, MAX_GROUP_SPAN_KM, type Coordinates } from "../../lib/planningLimits";

const PLACES_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.priceLevel",
  "places.priceRange",
  "places.currentOpeningHours",
  "places.types",
  "places.primaryType",
  "places.googleMapsUri",
  "places.websiteUri",
  "places.photos",
].join(",");

type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  priceRange?: { startPrice?: Money; endPrice?: Money };
  currentOpeningHours?: { openNow?: boolean };
  types?: string[];
  primaryType?: string;
  googleMapsUri?: string;
  websiteUri?: string;
  photos?: Array<{ name?: string }>;
};

function normalizePlace(raw: GooglePlace, fetchedAt: number): NormalizedPlace | null {
  const providerPlaceId = raw.id?.replace(/^places\//, "") ?? "";
  const lat = raw.location?.latitude;
  const lng = raw.location?.longitude;
  const name = raw.displayName?.text;
  if (!providerPlaceId || lat == null || lng == null || !name) return null;
  const min = inrAmount(raw.priceRange?.startPrice);
  const max = inrAmount(raw.priceRange?.endPrice);

  return {
    provider: "google",
    providerPlaceId,
    name,
    formattedAddress: raw.formattedAddress,
    lat,
    lng,
    primaryType: raw.primaryType,
    types: raw.types ?? [],
    rating: raw.rating,
    userRatingCount: raw.userRatingCount,
    priceLevel: raw.priceLevel,
    priceRangeInr: min != null && (max == null || max >= min) ? { min, max } : undefined,
    openNow: raw.currentOpeningHours?.openNow,
    websiteUri: raw.websiteUri,
    googleMapsUri: raw.googleMapsUri,
    photoReference: raw.photos?.[0]?.name,
    sourceFetchedAt: fetchedAt,
  };
}

function filterPlaces(
  places: NormalizedPlace[],
  opts: { minRating?: number; openNow?: boolean },
): NormalizedPlace[] {
  return places.filter((p) => {
    if (opts.minRating != null && (p.rating ?? 0) < opts.minRating) return false;
    if (opts.openNow === true && p.openNow !== true) return false;
    return true;
  });
}

async function googleFetch(
  apiKey: string,
  url: string,
  body: Record<string, unknown>,
  fields = PLACES_FIELD_MASK,
): Promise<{ places?: GooglePlace[] }> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": fields,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Places API error ${res.status}: ${text.slice(0, 500)}`);
  }
  return (await res.json()) as { places?: GooglePlace[] };
}

export async function searchStartingPoints(apiKey: string, textQuery: string, near?: Coordinates) {
  const result = await googleFetch(apiKey, "https://places.googleapis.com/v1/places:searchText", {
    textQuery,
    pageSize: 5,
    regionCode: "IN",
    ...(near && { locationBias: { circle: { center: {
      latitude: near.lat, longitude: near.lng,
    }, radius: Math.min(50, MAX_GROUP_SPAN_KM) * 1000 } } }),
  }, "places.id,places.displayName,places.formattedAddress,places.location");
  const now = Date.now();
  return (result.places ?? []).flatMap((place) => {
    const normalized = normalizePlace(place, now);
    return normalized ? [normalized] : [];
  });
}

export async function searchNearbyPlaces(
  apiKey: string,
  params: PlaceSearchParams,
): Promise<NormalizedPlace[]> {
  const fetchedAt = Date.now();
  const maxResultCount = Math.min(params.maxResultCount ?? 20, 20);

  const body: Record<string, unknown> = {
    maxResultCount,
    locationRestriction: {
      circle: {
        center: { latitude: params.centerLat, longitude: params.centerLng },
        radius: params.radiusMeters,
      },
    },
  };
  if (params.includedTypes?.length) {
    body.includedTypes = params.includedTypes;
  }
  const data = await googleFetch(
    apiKey,
    "https://places.googleapis.com/v1/places:searchNearby",
    body,
  );

  const places = (data.places ?? [])
    .map((p) => normalizePlace(p, fetchedAt))
    .filter((p): p is NormalizedPlace => p !== null);

  return filterPlaces(places, {
    minRating: params.minRating,
    openNow: params.openNow,
  });
}

export async function searchTextPlaces(
  apiKey: string,
  params: PlaceSearchParams,
): Promise<NormalizedPlace[]> {
  const fetchedAt = Date.now();
  if (!params.textQuery) {
    throw new Error("textQuery is required for text search");
  }

  const body: Record<string, unknown> = {
    textQuery: params.textQuery,
    maxResultCount: Math.min(params.maxResultCount ?? 20, 20),
    locationBias: {
      circle: {
        center: { latitude: params.centerLat, longitude: params.centerLng },
        radius: params.radiusMeters,
      },
    },
  };
  if (params.openNow) {
    body.openNow = true;
  }
  if (params.minRating != null) {
    body.minRating = params.minRating;
  }

  const data = await googleFetch(
    apiKey,
    "https://places.googleapis.com/v1/places:searchText",
    body,
  );

  const places = (data.places ?? [])
    .map((p) => normalizePlace(p, fetchedAt))
    .filter((p): p is NormalizedPlace => p !== null);

  return filterPlaces(places, {
    minRating: params.minRating,
    openNow: params.openNow,
  });
}

/** Discover places via nearby and/or text search, dedupe by place ID. */
export async function discoverPlaces(
  apiKey: string,
  params: PlaceSearchParams,
): Promise<NormalizedPlace[]> {
  const seen = new Map<string, NormalizedPlace>();

  if (params.includedTypes?.length) {
    const nearby = await searchNearbyPlaces(apiKey, params);
    for (const p of nearby) seen.set(p.providerPlaceId, p);
  }

  if (params.textQuery) {
    const text = await searchTextPlaces(apiKey, params);
    for (const p of text) seen.set(p.providerPlaceId, p);
  }

  if (!params.includedTypes?.length && !params.textQuery) {
    throw new Error("Either includedTypes or textQuery is required");
  }

  return Array.from(seen.values());
}

/** Haversine km — for candidate pruning only, not production scoring. */
export function distanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  return coordinateDistanceKm({ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 });
}

/** Max venue destinations per route-matrix request (participants × venues ≤ 100). */
export function getRoutedCandidateLimit(participantCount: number): number {
  const safeLimit = Math.max(1, Math.floor(100 / participantCount));
  return Math.min(16, safeLimit);
}

/** Prune candidates to maxCount using centroid distance before route matrix. */
export function pruneCandidates(
  origins: Array<{ lat: number; lng: number }>,
  places: NormalizedPlace[],
  maxCount: number,
): NormalizedPlace[] {
  if (places.length <= maxCount) return places;
  const centerLat =
    origins.reduce((s, o) => s + o.lat, 0) / origins.length;
  const centerLng =
    origins.reduce((s, o) => s + o.lng, 0) / origins.length;

  return [...places]
    .sort((a, b) => {
      const da = distanceKm(centerLat, centerLng, a.lat, a.lng);
      const db = distanceKm(centerLat, centerLng, b.lat, b.lng);
      return da - db;
    })
    .slice(0, maxCount);
}

export { normalizePlace };
