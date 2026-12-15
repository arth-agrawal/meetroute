import { TRAVEL_MODES, travelModeLabel, type TravelModeOption } from "@/lib/travelModes";
import type { ReactNode } from "react";
import { fareLabel } from "@/lib/fareLabel";
import type { FareRange } from "../../convex/lib/scoring/tripBudget";
import { meetupModeExclusion } from "../../convex/lib/planningLimits";

export type TravelComparison = {
  preferredMode?: string;
  allowedModes?: string[];
  maxBudgetInr?: number;
  maxMinutes?: number;
  modes: { mode: string; durationSec: number; source: "google" | "openrouteservice" | "osrm" | "mock";
    distanceMeters?: number; fare?: FareRange; excluded?: string }[];
};

const MAPS_MODE: Partial<Record<TravelModeOption["id"], string>> = {
  DRIVE: "driving",
  WALK: "walking",
  TRANSIT: "transit",
};

type Props = {
  personName: string;
  suggestedMode?: string;
  selectedMode?: string;
  comparison: TravelComparison;
  onModeSelect?: (mode: string) => void;
  onRoutePreview?: (mode: string) => void;
  previewedModes?: string[];
  summary?: ReactNode;
  accordionName?: string;
  directions?: { origin: { lat: number; lng: number }; destination: { lat: number; lng: number } };
};

export function TravelModeChoices({
  personName, suggestedMode, selectedMode = suggestedMode, comparison, directions,
  onModeSelect, summary, accordionName, onRoutePreview, previewedModes = [],
}: Props) {
  const preferred = comparison.modes.find((option) => option.mode === comparison.preferredMode);
  const suggested = comparison.modes.find((option) => option.mode === suggestedMode);
  const mapsLink = directions && new URLSearchParams({
    api: "1",
    origin: `${directions.origin.lat},${directions.origin.lng}`,
    destination: `${directions.destination.lat},${directions.destination.lng}`,
  });
  const saving = preferred && suggested && (preferred.source === "mock") === (suggested.source === "mock")
    ? Math.round(preferred.durationSec / 60) - Math.round(suggested.durationSec / 60)
    : 0;

  return (
    <details className="travel-mode-choices" name={accordionName} onClick={(event) => event.stopPropagation()}>
      <summary aria-label={`Compare travel modes for ${personName}`}>
        {summary ?? <>Compare modes
          {saving > 0 && <span> · Save {saving} min with {travelModeLabel(suggestedMode)?.toLowerCase()}</span>}
        </>}
      </summary>
      {(comparison.maxBudgetInr != null || comparison.maxMinutes != null) && (
        <p className="trip-mode-limits">
          {comparison.maxBudgetInr != null && `Budget ₹${comparison.maxBudgetInr}`}
          {comparison.maxBudgetInr != null && comparison.maxMinutes != null && " · "}
          {comparison.maxMinutes != null && `${comparison.maxMinutes} min limit`}
        </p>
      )}
      <ul className="travel-mode-choices__grid" aria-label={`Travel options for ${personName}`}>
        {TRAVEL_MODES.map(({ id, label }) => {
          const option = comparison.modes.find((item) => item.mode === id);
          const isSuggested = id === suggestedMode;
          const isPreferred = id === comparison.preferredMode;
          const isSelected = id === selectedMode;
          const excluded = (option && meetupModeExclusion(id, option.durationSec)) ?? option?.excluded ??
            (comparison.allowedModes && !comparison.allowedModes.includes(id) ? "Mode off" : undefined);
          const available = option && !excluded;
          const mapsMode = MAPS_MODE[id];
          const tile = <>
            <span className="mode-tile__label">{label}</span>
            <strong>{option ? `${Math.round(option.durationSec / 60)} min` : "No estimate"}</strong>
            {option && <span className="mode-tile__fare">{option.fare ? fareLabel(option.fare) : "Fare unavailable"}</span>}
            {excluded && <small>{excluded}</small>}
            {(isSuggested || isPreferred || (option?.source === "mock" && !summary)) && (
              <small>{[isSuggested && "Suggested", isPreferred && "Preferred",
                option?.source === "mock" && !summary && "Sample"].filter(Boolean).join(" · ")}</small>
            )}
          </>;
          return (
            <li key={id} className={isSelected ? "travel-mode-choices__suggested" : undefined}>
              {onModeSelect ? (
                <button type="button" className="mode-tile"
                  disabled={!available} aria-pressed={isSelected}
                  onClick={() => onModeSelect(id)}>
                  {tile}
                </button>
              ) : <div className="mode-tile">{tile}</div>}
              <div className="mode-tile__actions">
                {available && onRoutePreview && (
                  <button type="button" aria-pressed={previewedModes.includes(id)}
                    aria-label={`Preview ${label} route for ${personName}`} onClick={() => onRoutePreview(id)}>
                    {previewedModes.includes(id) ? "On map" : "Preview"}
                  </button>
                )}
                {mapsLink && mapsMode && !excluded && (
                  <a href={`https://www.google.com/maps/dir/?${mapsLink}&travelmode=${mapsMode}`}
                    target="_blank" rel="noopener noreferrer" aria-label={`${label} directions for ${personName}`}>
                    Directions
                  </a>
                )}
                {id === "TWO_WHEELER" && !excluded && (
                  <a href="https://www.rapido.bike/" target="_blank" rel="noopener noreferrer"
                    aria-label={`Check bike taxi availability in Rapido for ${personName}`}>
                    Check Rapido
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {previewedModes.length > 0 && (
        <a className="trip-mode-map-link" href="#meetup-map">{previewedModes.length} {previewedModes.length === 1 ? "mode" : "modes"} on the map →</a>
      )}
    </details>
  );
}
