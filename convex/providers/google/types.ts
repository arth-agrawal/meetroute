export type NormalizedPlace = {
  provider: "google" | "demo" | "openrouteservice";
  providerPlaceId: string;
  name: string;
  formattedAddress?: string;
  lat: number;
  lng: number;
  primaryType?: string;
  types: string[];
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  priceRangeInr?: { min: number; max?: number };
  openNow?: boolean;
  websiteUri?: string;
  googleMapsUri?: string;
  photoReference?: string;
  sourceFetchedAt: number;
};

export type TravelMode =
  | "DRIVE"
  | "TRANSIT"
  | "WALK"
  | "BICYCLE"
  | "TWO_WHEELER";

export type NormalizedRoute = {
  provider: "google" | "openrouteservice" | "osrm" | "mock";
  originKey: string;
  destinationKey: string;
  travelMode: TravelMode;
  durationSeconds: number;
  distanceMeters: number;
  staticDurationSeconds?: number;
  transitFareInr?: number;
  condition?: string;
  /** Transit leg summaries when travelMode is TRANSIT. */
  transitLegs?: Array<{
    mode: string;
    description: string;
    durationSeconds: number;
  }>;
  transfers?: number;
  /** Encoded polyline from computeRoutes (street/transit geometry). */
  encodedPolyline?: string;
  sourceFetchedAt: number;
};

export type PlaceSearchParams = {
  centerLat: number;
  centerLng: number;
  radiusMeters: number;
  includedTypes?: string[];
  textQuery?: string;
  minRating?: number;
  openNow?: boolean;
  maxResultCount?: number;
};
