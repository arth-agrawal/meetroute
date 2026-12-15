"use client";

import type { ActivityCategory } from "@/lib/categories";

const CATEGORIES: { id: ActivityCategory; label: string }[] = [
  { id: "restaurant", label: "Restaurant" },
  { id: "cafe", label: "Café" },
  { id: "bakery", label: "Bakery" },
  { id: "dessert", label: "Dessert" },
  { id: "bar", label: "Bar" },
  { id: "movie_theater", label: "Movie theater" },
  { id: "bowling", label: "Bowling" },
  { id: "amusement", label: "Amusement" },
  { id: "tourist_attraction", label: "Attraction" },
  { id: "shopping_mall", label: "Mall" },
  { id: "park", label: "Park" },
  { id: "gym", label: "Gym" },
  { id: "sports_complex", label: "Sports complex" },
  { id: "badminton", label: "Badminton" },
  { id: "football_turf", label: "Football turf" },
  { id: "swimming_pool", label: "Swimming pool" },
  { id: "stadium", label: "Stadium" },
  { id: "coworking", label: "Coworking" },
  { id: "library", label: "Library" },
  { id: "custom", label: "Custom search" },
];

export type PlaceSearchFiltersValue = {
  activityCategory: ActivityCategory;
  activityQuery?: string;
  searchRadiusMeters: number;
  minVenueRating?: number;
  openNowOnly?: boolean;
};

type Props = {
  value: PlaceSearchFiltersValue;
  onChange: (v: PlaceSearchFiltersValue) => void;
  disabled?: boolean;
};

export function PlaceSearchFilters({ value, onChange, disabled }: Props) {
  return (
    <div className="place-search-filters">
      <label className="label">Activity category</label>
      <select
        className="field"
        disabled={disabled}
        value={value.activityCategory}
        onChange={(e) =>
          onChange({
            ...value,
            activityCategory: e.target.value as ActivityCategory,
          })
        }
      >
        {CATEGORIES.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>

      {value.activityCategory === "custom" && (
        <>
          <label className="label">Search query</label>
          <input
            className="field"
            disabled={disabled}
            value={value.activityQuery ?? ""}
            onChange={(e) =>
              onChange({ ...value, activityQuery: e.target.value })
            }
            placeholder="e.g. rooftop restaurant"
          />
        </>
      )}

      <label className="label">Search radius (km)</label>
      <input
        className="field"
        type="number"
        min={1}
        max={25}
        disabled={disabled}
        value={Math.round(value.searchRadiusMeters / 1000)}
        onChange={(e) =>
          onChange({
            ...value,
            searchRadiusMeters: Math.max(1000, Number(e.target.value) * 1000),
          })
        }
      />

      <label className="label">Minimum rating</label>
      <input
        className="field"
        type="number"
        min={0}
        max={5}
        step={0.1}
        disabled={disabled}
        value={value.minVenueRating ?? ""}
        onChange={(e) =>
          onChange({
            ...value,
            minVenueRating: e.target.value ? Number(e.target.value) : undefined,
          })
        }
        placeholder="Optional"
      />

      <label className="label" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <input
          type="checkbox"
          disabled={disabled}
          checked={value.openNowOnly ?? false}
          onChange={(e) =>
            onChange({ ...value, openNowOnly: e.target.checked || undefined })
          }
        />
        Open now only
      </label>
    </div>
  );
}

export { CATEGORIES };
