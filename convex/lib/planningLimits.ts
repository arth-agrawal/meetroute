import { ConvexError } from "convex/values";

export const BENGALURU_ORIGIN = { lat: 12.9716, lng: 77.5946 };
export const MAX_GROUP_SPAN_KM = 60;
export const MAX_GROUP_SIZE = 8;
export const MAX_PERSON_NAME_LENGTH = 40;
export const MAX_ROUTE_MINUTES = 180;
export const MAX_ROUTE_BUDGET_INR = 5000;
export const MEETUP_MODES = ["DRIVE", "TRANSIT", "WALK", "TWO_WHEELER"] as const;
export const WALK_ROUTE_LIMIT_MINUTES = 15;

export function supportsMeetupMode(mode: string): mode is (typeof MEETUP_MODES)[number] {
  return MEETUP_MODES.some((option) => option === mode);
}

export function meetupModeExclusion(mode: string, seconds: number, maxWalkingMinutes = WALK_ROUTE_LIMIT_MINUTES) {
  if (!supportsMeetupMode(mode)) return "Mode off";
  if (mode === "WALK" && (seconds >= WALK_ROUTE_LIMIT_MINUTES * 60 || seconds > maxWalkingMinutes * 60)) {
    return "Walk must be under 15 min";
  }
}

export type Coordinates = { lat: number; lng: number };

export function validCoordinates({ lat, lng }: Coordinates) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function distanceKm(from: Coordinates, to: Coordinates) {
  const radians = Math.PI / 180;
  const a = Math.sin((to.lat - from.lat) * radians / 2) ** 2 +
    Math.cos(to.lat * radians) * Math.cos(from.lat * radians) *
    Math.sin((to.lng - from.lng) * radians / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function validateMeetupArea(origins: Array<Coordinates | undefined>, sample = false) {
  const locations = origins.filter((origin): origin is Coordinates => origin !== undefined);
  if (locations.some((origin) => !validCoordinates(origin))) {
    throw new ConvexError("Choose a valid starting point.");
  }
  if (sample && locations.some((origin) => distanceKm(BENGALURU_ORIGIN, origin) > 30)) {
    throw new ConvexError("The sample uses Bengaluru locations. Turn off sample estimates to plan in another city.");
  }
  if (locations.some((origin, index) =>
    locations.slice(index + 1).some((other) => distanceKm(origin, other) > MAX_GROUP_SPAN_KM),
  )) {
    throw new ConvexError(`Choose starting points in the same metro area, within ${MAX_GROUP_SPAN_KM} km of each other.`);
  }
}

export function normalizePersonName(value: string, fallback?: string) {
  const name = value.trim() || fallback;
  if (!name || name.length > MAX_PERSON_NAME_LENGTH) {
    throw new ConvexError(`Enter a name of 1 to ${MAX_PERSON_NAME_LENGTH} characters.`);
  }
  return name;
}

export function validateTripLimits(input: {
  allowedModes?: string[]; maxBudgetInr?: number; maxMinutes?: number;
}) {
  const { allowedModes, maxBudgetInr, maxMinutes } = input;
  if (allowedModes && (allowedModes.length === 0 ||
    new Set(allowedModes).size !== allowedModes.length ||
    allowedModes.some((mode) => !supportsMeetupMode(mode)))) {
    throw new ConvexError("Choose at least one supported travel mode.");
  }
  if (maxBudgetInr !== undefined &&
    (!Number.isInteger(maxBudgetInr) || maxBudgetInr < 0 || maxBudgetInr > MAX_ROUTE_BUDGET_INR)) {
    throw new ConvexError(`Enter a travel budget between ₹0 and ₹${MAX_ROUTE_BUDGET_INR}.`);
  }
  if (maxMinutes !== undefined &&
    (!Number.isInteger(maxMinutes) || maxMinutes < 1 || maxMinutes > MAX_ROUTE_MINUTES)) {
    throw new ConvexError(`Enter a trip limit between 1 and ${MAX_ROUTE_MINUTES} minutes.`);
  }
}
