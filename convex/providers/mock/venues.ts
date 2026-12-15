/**
 * Mock venue data — ONLY for USE_MOCK_PROVIDER_DATA=true or tests.
 * Never used in production recommendation path when flag is false.
 */
import type { NormalizedPlace } from "../google/types";

const now = () => Date.now();

export const MOCK_CINEMAS: NormalizedPlace[] = [
  {
    provider: "google",
    providerPlaceId: "mock-pvr-orion",
    name: "PVR Orion Mall",
    formattedAddress: "Rajajinagar, Bengaluru",
    lat: 13.0112,
    lng: 77.5534,
    primaryType: "movie_theater",
    types: ["movie_theater"],
    rating: 4.4,
    userRatingCount: 1200,
    priceLevel: "PRICE_LEVEL_MODERATE",
    openNow: true,
    googleMapsUri: "https://maps.google.com/?q=PVR+Orion+Mall",
    sourceFetchedAt: now(),
  },
  {
    provider: "google",
    providerPlaceId: "mock-inox-garuda",
    name: "INOX Garuda Mall",
    formattedAddress: "Ashok Nagar, Bengaluru",
    lat: 12.9698,
    lng: 77.61,
    primaryType: "movie_theater",
    types: ["movie_theater"],
    rating: 4.2,
    userRatingCount: 980,
    openNow: true,
    googleMapsUri: "https://maps.google.com/?q=INOX+Garuda+Mall",
    sourceFetchedAt: now(),
  },
];

export const MOCK_CAFES: NormalizedPlace[] = [
  {
    provider: "google",
    providerPlaceId: "mock-third-wave",
    name: "Third Wave Coffee",
    formattedAddress: "Indiranagar, Bengaluru",
    lat: 12.9784,
    lng: 77.6408,
    primaryType: "cafe",
    types: ["cafe"],
    rating: 4.5,
    userRatingCount: 2100,
    priceLevel: "PRICE_LEVEL_MODERATE",
    openNow: true,
    googleMapsUri: "https://maps.google.com/?q=Third+Wave+Coffee+Indiranagar",
    sourceFetchedAt: now(),
  },
  {
    provider: "google",
    providerPlaceId: "mock-blue-tokai",
    name: "Blue Tokai",
    formattedAddress: "Koramangala, Bengaluru",
    lat: 12.9352,
    lng: 77.6245,
    primaryType: "cafe",
    types: ["cafe"],
    rating: 4.4,
    userRatingCount: 1500,
    openNow: true,
    googleMapsUri: "https://maps.google.com/?q=Blue+Tokai+Koramangala",
    sourceFetchedAt: now(),
  },
];

export function getMockPlaces(category: string): NormalizedPlace[] {
  if (category === "movie_theater" || category === "movie") {
    return MOCK_CINEMAS.map((p) => ({ ...p, sourceFetchedAt: now() }));
  }
  return MOCK_CAFES.map((p) => ({ ...p, sourceFetchedAt: now() }));
}
