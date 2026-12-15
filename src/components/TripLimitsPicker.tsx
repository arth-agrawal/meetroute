import { TRAVEL_MODES } from "@/lib/travelModes";
import { MAX_ROUTE_BUDGET_INR, MAX_ROUTE_MINUTES, MEETUP_MODES, supportsMeetupMode } from "../../convex/lib/planningLimits";

export type TripLimitsDraft = {
  allowedModes: string[];
  budget: string;
  minutes: string;
};

export function newTripLimits(saved?: { allowedModes?: string[]; maxBudgetInr?: number; maxMinutes?: number }): TripLimitsDraft {
  const currentModes = saved?.allowedModes?.filter(supportsMeetupMode);
  return {
    allowedModes: currentModes?.length ? currentModes : [...MEETUP_MODES],
    budget: saved?.maxBudgetInr?.toString() ?? "",
    minutes: saved?.maxMinutes?.toString() ?? "",
  };
}

export function toTripLimits({ allowedModes, budget, minutes }: TripLimitsDraft) {
  return {
    allowedModes,
    maxBudgetInr: budget === "" ? undefined : Number(budget),
    maxMinutes: minutes === "" ? undefined : Number(minutes),
  };
}

export function TripLimitsPicker({ label, value, onChange }: {
  label: string;
  value: TripLimitsDraft;
  onChange: (value: TripLimitsDraft) => void;
}) {
  function toggleMode(mode: string) {
    const checked = value.allowedModes.includes(mode);
    const allowedModes = checked
      ? value.allowedModes.filter((option) => option !== mode)
      : [...value.allowedModes, mode];
    if (allowedModes.length) onChange({ ...value, allowedModes });
  }

  return (
    <details className="trip-limits">
      <summary aria-label={`Travel options for ${label}`}>Travel options
        <span>{value.allowedModes.length === MEETUP_MODES.length ? "Any mode" : `${value.allowedModes.length} selected`}
          {value.budget !== "" && ` · ₹${value.budget} max`}</span>
      </summary>
      <div className="trip-limits__body">
        <div className="trip-limits__modes" role="group" aria-label={`Allowed travel modes for ${label}`}>
          {TRAVEL_MODES.map(({ id, label: name }) => (
            <button type="button" key={id} aria-pressed={value.allowedModes.includes(id)}
              disabled={value.allowedModes.length === 1 && value.allowedModes.includes(id)}
              onClick={() => toggleMode(id)}>{name}</button>
          ))}
        </div>
        <p className="form-hint">Walking is under 15 min. Check bike taxi availability and fares with the ride app.</p>
        <div className="trip-limits__fields">
          <label>One-way budget (₹)<input className="field" type="number" min={0} max={MAX_ROUTE_BUDGET_INR}
            value={value.budget} placeholder="Optional" onChange={(event) => onChange({ ...value, budget: event.target.value })} /></label>
          <label>Trip limit (min)<input className="field" type="number" min={1} max={MAX_ROUTE_MINUTES}
            value={value.minutes} placeholder="Optional" onChange={(event) => onChange({ ...value, minutes: event.target.value })} /></label>
        </div>
      </div>
    </details>
  );
}
