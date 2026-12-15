/**
 * Verified Bengaluru landmarks & restaurants for the Groww / ORS demo.
 * Coordinates checked against public map listings; used when Google Places is unavailable.
 */
import type { NormalizedPlace } from "../providers/google/types";

export type DemoLandmark = {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
};

/** Starting points friends can pick without Google autocomplete. */
export const BENGALURU_LANDMARKS: DemoLandmark[] = [
  {
    id: "whitefield-phoenix",
    name: "Phoenix Marketcity",
    area: "Whitefield, Bengaluru",
    lat: 12.9970,
    lng: 77.6965,
  },
  {
    id: "hsr-bda",
    name: "HSR BDA Complex",
    area: "HSR Layout, Bengaluru",
    lat: 12.9116,
    lng: 77.6389,
  },
  {
    id: "indiranagar-100ft",
    name: "Indiranagar 100 Feet Road",
    area: "Indiranagar, Bengaluru",
    lat: 12.9784,
    lng: 77.6408,
  },
  {
    id: "koramangala-5th",
    name: "Koramangala 5th Block",
    area: "Koramangala, Bengaluru",
    lat: 12.9346,
    lng: 77.6205,
  },
  {
    id: "mg-road",
    name: "MG Road Metro",
    area: "MG Road, Bengaluru",
    lat: 12.9756,
    lng: 77.6063,
  },
  {
    id: "jayanagar-4th",
    name: "Jayanagar 4th Block",
    area: "Jayanagar, Bengaluru",
    lat: 12.9308,
    lng: 77.5838,
  },
  {
    id: "malleshwaram-circle",
    name: "Malleshwaram Circle",
    area: "Malleshwaram, Bengaluru",
    lat: 13.0035,
    lng: 77.5645,
  },
  {
    id: "electronic-city",
    name: "Electronic City Phase 1",
    area: "Electronic City, Bengaluru",
    lat: 12.8390,
    lng: 77.6770,
  },
];

/** Real restaurants used as ORS / demo venue candidates. */
export const BENGALURU_DEMO_RESTAURANTS: NormalizedPlace[] = [
  {
    provider: "demo",
    providerPlaceId: "demo-rd-cafe-koramangala",
    name: "RD Cafe",
    formattedAddress: "ST Bed Layout, Koramangala, Bengaluru",
    lat: 12.9352743,
    lng: 77.6309060,
    primaryType: "restaurant",
    types: ["restaurant", "cafe"],
    googleMapsUri: "https://www.google.com/maps/search/?api=1&query=RD+Cafe+Koramangala",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-bagelstein-egl",
    name: "Bagelstein",
    formattedAddress: "Embassy GolfLinks, Bengaluru",
    lat: 12.9491009,
    lng: 77.6436704,
    primaryType: "cafe",
    types: ["cafe"],
    googleMapsUri: "https://www.google.com/maps/search/?api=1&query=Bagelstein+Embassy+GolfLinks+Bengaluru",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-dyn-egl",
    name: "DYN at Hilton",
    formattedAddress: "Embassy GolfLinks, Bengaluru",
    lat: 12.94849,
    lng: 77.64564,
    primaryType: "restaurant",
    types: ["restaurant"],
    googleMapsUri: "https://www.google.com/maps/search/?api=1&query=DYN+Hilton+Embassy+GolfLinks+Bengaluru",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-toit-indiranagar",
    name: "Toit Brewpub",
    formattedAddress: "298, 100 Feet Road, Indiranagar, Bengaluru",
    lat: 12.9795,
    lng: 77.6408,
    primaryType: "restaurant",
    types: ["restaurant", "bar"],
    rating: 4.4,
    userRatingCount: 18000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=Toit+Brewpub+Indiranagar",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-truffles-koramangala",
    name: "Truffles",
    formattedAddress: "22, Koramangala 5th Block, Bengaluru",
    lat: 12.9338,
    lng: 77.6144,
    primaryType: "restaurant",
    types: ["restaurant"],
    rating: 4.3,
    userRatingCount: 22000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=Truffles+Koramangala",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-meghana-indiranagar",
    name: "Meghana Foods",
    formattedAddress: "Indiranagar, Bengaluru",
    lat: 12.9781,
    lng: 77.6412,
    primaryType: "restaurant",
    types: ["restaurant"],
    rating: 4.2,
    userRatingCount: 25000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=Meghana+Foods+Indiranagar",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-biergarten-whitefield",
    name: "Biergarten",
    formattedAddress: "Whitefield, Bengaluru",
    lat: 12.9699,
    lng: 77.7499,
    primaryType: "restaurant",
    types: ["restaurant", "bar"],
    rating: 4.3,
    userRatingCount: 9000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=Biergarten+Whitefield",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-ctr-malleshwaram",
    name: "CTR (Central Tiffin Room)",
    formattedAddress: "Malleshwaram, Bengaluru",
    lat: 12.9982,
    lng: 77.5694,
    primaryType: "restaurant",
    types: ["restaurant"],
    rating: 4.5,
    userRatingCount: 15000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=CTR+Malleshwaram",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-burma-burma",
    name: "Burma Burma",
    formattedAddress: "Indiranagar, Bengaluru",
    lat: 12.9705,
    lng: 77.6410,
    primaryType: "restaurant",
    types: ["restaurant"],
    rating: 4.5,
    userRatingCount: 8000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=Burma+Burma+Indiranagar",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-nagarjuna-koramangala",
    name: "Nagarjuna",
    formattedAddress: "Koramangala, Bengaluru",
    lat: 12.9355,
    lng: 77.6228,
    primaryType: "restaurant",
    types: ["restaurant"],
    rating: 4.1,
    userRatingCount: 12000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=Nagarjuna+Koramangala",
    sourceFetchedAt: 0,
  },
  {
    provider: "demo",
    providerPlaceId: "demo-hole-in-wall",
    name: "The Hole in the Wall Cafe",
    formattedAddress: "Koramangala 4th Block, Bengaluru",
    lat: 12.9352,
    lng: 77.6245,
    primaryType: "restaurant",
    types: ["cafe", "restaurant"],
    rating: 4.4,
    userRatingCount: 7000,
    openNow: true,
    googleMapsUri:
      "https://www.google.com/maps/search/?api=1&query=Hole+in+the+Wall+Cafe+Koramangala",
    sourceFetchedAt: 0,
  },
];

/** Prefill for reviewers: four friends across Bengaluru. */
export const SAMPLE_DINNER_FRIENDS: Array<{
  name: string;
  landmarkId: string;
  isCreator: boolean;
  travelMode: "DRIVE" | "TRANSIT" | "WALK";
}> = [
  { name: "Arth", landmarkId: "whitefield-phoenix", isCreator: true, travelMode: "DRIVE" },
  { name: "Om", landmarkId: "hsr-bda", isCreator: false, travelMode: "TRANSIT" },
  { name: "Priya", landmarkId: "indiranagar-100ft", isCreator: false, travelMode: "DRIVE" },
  { name: "Rahul", landmarkId: "koramangala-5th", isCreator: false, travelMode: "WALK" },
];

export function getDemoRestaurants(): NormalizedPlace[] {
  const now = Date.now();
  return BENGALURU_DEMO_RESTAURANTS.map((p) => ({
    ...p,
    priceRangeInr: p.primaryType === "cafe" ? { min: 300, max: 700 } : { min: 500, max: 1000 },
    sourceFetchedAt: now,
  }));
}

export function landmarkById(id: string): DemoLandmark | undefined {
  return BENGALURU_LANDMARKS.find((l) => l.id === id);
}

export function landmarkToOrigin(landmark: DemoLandmark) {
  return {
    lat: landmark.lat,
    lng: landmark.lng,
    label: `${landmark.name}, ${landmark.area}`,
    displayName: landmark.name,
    formattedAddress: landmark.area,
    placeId: landmark.id,
  };
}
