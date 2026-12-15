import { SourceBadge } from "./SourceBadge";
import { travelModeLabel } from "@/lib/travelModes";
import type { TravelComparison } from "./TravelModeChoices";
import { getEffectiveTripFare, getTripOverride } from "../../convex/lib/scoring/selectedTrips";
import { sumFares } from "../../convex/lib/scoring/tripBudget";
import { fareLabel } from "@/lib/fareLabel";

type TripOption = {
  _id: string;
  venueName: string;
  rank: number;
  dataSource: string;
  venueLat?: number;
  venueLng?: number;
  routes: {
    participantId: string;
    displayName: string;
    totalDurationSec: number;
    distanceMeters?: number;
    routeUnavailable?: boolean;
    dataSource?: string;
    primaryTravelMode?: string;
    selectedTravelMode?: string;
    travelComparison?: TravelComparison;
  }[];
};

type Props = {
  options: TripOption[];
  onVenueSelect?: (id: string) => void;
};

export function TripComparison({ options, onVenueSelect }: Props) {
  if (options.length < 2) return null;

  const people = new Map<string, string>();
  const useSuggestedModes = options.some(({ routes }) => routes.some((route) => route.travelComparison));
  const tripsByOption = options.map(({ routes }) => {
    const trips = new Map<string, { minutes: number; mode?: string }>();
    for (const route of routes) {
      people.set(route.participantId, route.displayName);
      if (!route.routeUnavailable && route.dataSource !== "unavailable") {
        const override = getTripOverride(route);
        trips.set(route.participantId, {
          minutes: Math.round((override?.durationSec ?? route.totalDurationSec) / 60),
          mode: override?.mode ?? route.primaryTravelMode,
        });
      }
    }
    return trips;
  });
  if (people.size === 0) return null;

  return (
    <section className="card trip-compare" aria-label="Compare trips by person">
      <div className="trip-compare__heading">
        <h2>Each person’s trip</h2>
        {options.some(({ dataSource }) => dataSource === "mock") && (
          <SourceBadge kind="mock" detail="sample times" />
        )}
      </div>
      <p className="form-hint">
        {useSuggestedModes && "Times reflect the current mode at each spot. "}
        Extra minutes are measured from each person’s fastest trip shown here.
      </p>
      <div className="trip-compare__scroll" role="region" aria-label="Travel times by meeting spot" tabIndex={0}>
        <table className="trip-compare__table" aria-label="Travel times by person and venue">
          <thead>
            <tr>
              <th scope="col">Person</th>
              {options.map((option) => {
                const label = <><span>#{option.rank}</span> {option.venueName}</>;
                return (
                  <th scope="col" key={option._id}>
                    {onVenueSelect && option.venueLat != null && option.venueLng != null ? (
                      <button type="button" aria-label={`Show option ${option.rank}, ${option.venueName}, on map`}
                        onClick={() => onVenueSelect(option._id)}>
                        {label}
                      </button>
                    ) : label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {Array.from(people, ([id, name]) => {
              const trips = tripsByOption.map((option) => option.get(id));
              const fastest = Math.min(...trips.map((trip) => trip?.minutes ?? Infinity));
              return (
                <tr key={id}>
                  <th scope="row">{name}</th>
                  {trips.map((trip, index) => (
                    <td key={options[index]._id}>
                      {trip === undefined ? <span title="Route unavailable">—</span> : (
                        <>
                          <strong>{trip.minutes} min</strong>
                          {useSuggestedModes && <small>{travelModeLabel(trip.mode)}</small>}
                          <small className={trip.minutes === fastest ? "trip-compare__fastest" : undefined}>
                            {trip.minutes === fastest ? "Fastest" : `+${trip.minutes - fastest} min`}
                          </small>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Group transport</th>
              {options.map((option) => {
                const fare = option.routes.length === people.size
                  ? sumFares(option.routes.map(getEffectiveTripFare)) : undefined;
                return <td key={option._id}>{fare ? fareLabel(fare) : "—"}</td>;
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
