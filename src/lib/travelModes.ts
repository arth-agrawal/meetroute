import { MEETUP_MODES, WALK_ROUTE_LIMIT_MINUTES } from "../../convex/lib/planningLimits";

export type TravelModeOption = {
  id: (typeof MEETUP_MODES)[number];
  label: string;
  hint: string;
};

export type TravelPreference = TravelModeOption["id"] | "ANY";

export const TRAVEL_MODES: TravelModeOption[] = [
  { id: "DRIVE", label: "Cab", hint: "One-way hired cab estimate" },
  {
    id: "TRANSIT",
    label: "Public transport",
    hint: "Bus, metro and local rail when available",
  },
  { id: "WALK", label: "Walking", hint: `Under ${WALK_ROUTE_LIMIT_MINUTES} min` },
  { id: "TWO_WHEELER", label: "Bike taxi", hint: "Paid motorbike ride · check availability" },
];

export function travelModeLabel(mode?: string) {
  if (!mode) return undefined;
  const normalized = mode.toUpperCase();
  return TRAVEL_MODES.find((option) => option.id === normalized)?.label ??
    (normalized === "BICYCLE" ? "Previous mode" : undefined);
}

export const ACTIVITY_OPTIONS = [
  { id: "restaurant", mode: "dine" as const, label: "Dinner / restaurant" },
  { id: "cafe", mode: "dine" as const, label: "Café" },
  { id: "movie_theater", mode: "movie" as const, label: "Movie" },
];

export const PERSON_COLORS = [
  "#1a73e8",
  "#e8710a",
  "#34a853",
  "#d93025",
  "#9334e6",
  "#00897b",
];
