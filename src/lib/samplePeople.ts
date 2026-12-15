import type { LocationValue } from "@/components/LocationPicker";
import type { TravelModeOption } from "@/lib/travelModes";

/** Editable four-friend Bengaluru example for reviewers. */
export const SAMPLE_DINNER_FRIENDS: Array<{
  name: string;
  travelMode: TravelModeOption["id"];
  location: LocationValue;
}> = [
  {
    name: "Arth",
    travelMode: "DRIVE",
    location: {
      lat: 12.997,
      lng: 77.6965,
      placeId: "whitefield-phoenix",
      displayName: "Phoenix Marketcity",
      formattedAddress: "Whitefield, Bengaluru",
      label: "Phoenix Marketcity, Whitefield, Bengaluru",
    },
  },
  {
    name: "Om",
    travelMode: "TRANSIT",
    location: {
      lat: 12.9116,
      lng: 77.6389,
      placeId: "hsr-bda",
      displayName: "HSR BDA Complex",
      formattedAddress: "HSR Layout, Bengaluru",
      label: "HSR BDA Complex, HSR Layout, Bengaluru",
    },
  },
  {
    name: "Priya",
    travelMode: "DRIVE",
    location: {
      lat: 12.9784,
      lng: 77.6408,
      placeId: "indiranagar-100ft",
      displayName: "Indiranagar 100 Feet Road",
      formattedAddress: "Indiranagar, Bengaluru",
      label: "Indiranagar 100 Feet Road, Indiranagar, Bengaluru",
    },
  },
  {
    name: "Rahul",
    travelMode: "WALK",
    location: {
      lat: 12.9346,
      lng: 77.6205,
      placeId: "koramangala-5th",
      displayName: "Koramangala 5th Block",
      formattedAddress: "Koramangala, Bengaluru",
      label: "Koramangala 5th Block, Koramangala, Bengaluru",
    },
  },
];
