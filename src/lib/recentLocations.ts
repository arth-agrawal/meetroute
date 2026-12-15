import type { LocationValue } from "@/components/LocationPicker";

const KEY = "meetroute_recent_locations";
const MAX = 5;

export function getRecentLocations(): LocationValue[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    return (JSON.parse(raw) as LocationValue[]).filter((place) => Boolean(place?.placeId));
  } catch {
    return [];
  }
}

export function saveRecentLocation(loc: LocationValue) {
  if (typeof window === "undefined") return;
  const list = getRecentLocations().filter(
    (r) => r.placeId !== loc.placeId || r.label !== loc.label,
  );
  list.unshift(loc);
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Location selection still works when browser storage is unavailable.
  }
}
