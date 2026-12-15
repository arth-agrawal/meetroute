export type MobilityProvider =
  | "uber"
  | "ola"
  | "rapido"
  | "google_transit"
  | "google_walk"
  | "google_drive"
  | "google_two_wheeler";

export type MobilityMode =
  | "bike_taxi"
  | "auto"
  | "cab"
  | "transit"
  | "walk"
  | "drive";

export type FareType = "live" | "estimated" | "unavailable";

export type BookingUrlType =
  | "official_deeplink"
  | "official_web"
  | "configured_template";

export type MobilityOption = {
  provider: MobilityProvider;
  label: string;
  mode: MobilityMode;
  durationMinutes: number;
  distanceKm: number;
  fareMinInr?: number;
  fareMaxInr?: number;
  fareType: FareType;
  bookingUrl?: string;
  bookingUrlType?: BookingUrlType;
  sourceFetchedAt: number;
  note?: string;
  dataSource: "live" | "estimated" | "mock" | "unavailable";
};

export type LatLng = { lat: number; lng: number };

export type MobilityContext = {
  origin: LatLng;
  destination: LatLng;
  originLabel?: string;
  destinationLabel?: string;
  durationSeconds: number;
  distanceMeters: number;
  travelMode: "DRIVE" | "TRANSIT" | "WALK" | "TWO_WHEELER";
};
