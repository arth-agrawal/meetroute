import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import type { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getEffectiveTripFare, getTripOverride, summarizeTrips } from "../../convex/lib/scoring/selectedTrips";
import { PERSON_COLORS, travelModeLabel } from "@/lib/travelModes";
import type { RevealParticipant } from "./MapReveal";
import { TravelModeChoices } from "./TravelModeChoices";
import { OpenStreetMapCredit } from "./OpenStreetMapCredit";
import { fareLabel } from "@/lib/fareLabel";
import { estimateOuting, sumFares } from "../../convex/lib/scoring/tripBudget";

type Venue = FunctionReturnType<typeof api.domain.recommendations.listByPlan>[number];

type Props = {
  venue: Venue;
  people: RevealParticipant[];
  viewerId?: Id<"participants"> | null;
  isCreator: boolean;
  votes: number;
  busy: boolean;
  voting: boolean;
  voted: boolean;
  onModeSelect: (id: Id<"participants">, mode: string) => void;
  onRoutePreview?: (id: Id<"participants">, mode: string) => void;
  previewedModes?: Record<string, string[]>;
  onVote: () => void;
  onLock: () => void;
  venueTip?: ReactNode;
  tripTip?: ReactNode;
};

export function VenueDetails({
  venue, people, viewerId, isCreator, votes, busy, voting, voted, onModeSelect, onVote, onLock,
  onRoutePreview, previewedModes = {}, venueTip, tripTip,
}: Props) {
  const trips = venue.routes.filter((route) => !route.routeUnavailable && route.dataSource !== "unavailable").map((route) => {
    const override = getTripOverride(route);
    const mode = override?.mode ?? route.primaryTravelMode;
    const durationSec = override?.durationSec ?? route.totalDurationSec;
    return {
      route,
      mode,
      minutes: Math.round(durationSec / 60),
      fare: getEffectiveTripFare(route),
    };
  });
  const totals = trips.length && trips.length === venue.routes.length
    ? summarizeTrips(trips.map(({ minutes }) => minutes))
    : {
      longest: venue.scoreBreakdown.maxIndividualTravelMinutes,
      total: venue.scoreBreakdown.combinedTravelMinutes,
      gap: venue.scoreBreakdown.timeImbalanceMinutes,
    };
  const destination = venue.venueLat != null && venue.venueLng != null
    ? { lat: venue.venueLat, lng: venue.venueLng }
    : undefined;
  const mapsUrl = venue.googleMapsUri ?? (destination
    ? `https://www.google.com/maps/search/?api=1&query=${destination.lat},${destination.lng}`
    : undefined);
  const usesOsrm = trips.some(({ route }) => route.travelComparison?.modes.some(({ source }) => source === "osrm"));
  const addressParts = venue.formattedAddress?.split(",").map((part) => part.trim()) ?? [];
  const area = addressParts.length >= 3
    ? addressParts.slice(-4, -2).join(", ")
    : venue.neighbourhood ?? addressParts[0];
  const rideTotal = trips.length === venue.routes.length ? sumFares(trips.map(({ fare }) => fare)) : undefined;
  const price = venue.venuePriceRangeInr;
  const venueType = venue.primaryType ?? "";
  const cinema = venueType === "movie_theater";
  const dining = venueType.endsWith("restaurant") || ["cafe", "coffee_shop", "bakery"].includes(venueType);
  const outing = estimateOuting(rideTotal, price, venueType, trips.length);
  const venueSite = cinema
    ? `https://www.google.com/search?q=${encodeURIComponent(`${venue.venueName} ${venue.formattedAddress ?? area ?? ""} showtimes and tickets`)}`
    : venue.venueWebsiteUri;
  const infoSummary = cinema ? "Address, reviews & showtimes"
    : price && dining ? "Address, price guide & reviews" : "Address, reviews & more";
  const canCompare = trips.some(({ route }) => route.travelComparison);

  return (
    <section className="venue-detail card" aria-label="Selected meeting spot">
      <div className="venue-detail__header">
        <span>{venue.rank === 1 ? "Recommended venue" : `Venue ${venue.rank}`}</span>
        {venue.dataSource === "mock" && <span className="venue-detail__source">Sample times</span>}
        {venue.dataSource === "estimated" && <span className="venue-detail__source">Route estimates</span>}
      </div>
      <h2>{venue.venueName}</h2>
      <div className="venue-detail__meta">
        {area && <span>{area}</span>}
        {venue.venueRating != null && (
          <span className="venue-detail__rating" title="Venue rating out of five">
            <span aria-hidden>★</span> {venue.venueRating.toFixed(1)}
            {venue.userRatingCount != null && <span> ({venue.userRatingCount.toLocaleString("en-IN")})</span>}
          </span>
        )}
      </div>
      {venueTip && <div className="venue-info__tip">{venueTip}</div>}
      <details className={`venue-info${venueTip ? " venue-info--guided" : ""}`}>
        <summary aria-label="Venue details">
          <span className="venue-info__icon" aria-hidden>i</span>
          <span className="venue-info__label"><strong>Venue details</strong><small>{infoSummary}</small></span>
        </summary>
        <div className="venue-info__content">
          {venue.formattedAddress && <p><strong>Address</strong> {venue.formattedAddress}</p>}
          {price && dining && <p><strong>Price guide</strong> {fareLabel(price)} per person{venue.dataSource === "mock" && " · sample"}</p>}
          {cinema && <p>Ticket prices depend on the show and seats.</p>}
          {(venueSite || mapsUrl) && <div className="venue-info__links">
            {venueSite && <a href={venueSite} target="_blank" rel="noopener noreferrer">{cinema ? "Find showtimes and tickets" : "Visit venue website"} <span aria-hidden>↗</span></a>}
            {mapsUrl && <a href={mapsUrl} target="_blank" rel="noopener noreferrer">{venue.venueRating != null ? "Read reviews in Maps" : "View venue in Maps"} <span aria-hidden>↗</span></a>}
          </div>}
        </div>
      </details>
      <dl className="venue-detail__stats" aria-live="polite">
        <div><dt>Total travel</dt><dd>{totals.total} <span>min</span></dd></div>
        <div><dt>Longest trip</dt><dd>{totals.longest} <span>min</span></dd></div>
        <div><dt>Trip gap</dt><dd>{totals.gap} <span>min</span></dd></div>
      </dl>
      <div className="venue-cost" aria-live="polite">
        <span>Group transport <strong>{rideTotal ? fareLabel(rideTotal) : "Fare unavailable"}</strong></span>
        {outing && <span>Estimated outing <strong>{fareLabel(outing)}</strong></span>}
      </div>
      {rideTotal && <p className="venue-cost__note">
        {outing ? "Outing includes one-way travel and a meal per person." : "Transport estimates are one way."}
      </p>}
      <h3>Everyone’s trip</h3>
      {canCompare && !tripTip && <p className="venue-detail__trip-hint">Open a name to compare routes and fares.</p>}
      {tripTip && <div className="venue-info__tip">{tripTip}</div>}
      <ul className={`venue-detail__trips${tripTip ? " venue-detail__trips--guided" : ""}`}>
        {trips.map(({ route, mode, minutes }) => {
          const person = people.find(({ id }) => id === route.participantId);
          const line = <>
            <span className="venue-detail__person">
              <span className="venue-detail__dot" style={{ background: PERSON_COLORS[(person?.colorIndex ?? 0) % PERSON_COLORS.length] }} />
              {route.displayName}
            </span>
            <span className="venue-detail__trip-time">{travelModeLabel(mode)} <strong>{minutes} min</strong></span>
          </>;
          return (
            <li key={route.participantId}>
              {route.travelComparison ? (
                <TravelModeChoices
                  personName={route.displayName}
                  suggestedMode={route.primaryTravelMode}
                  selectedMode={mode}
                  comparison={route.travelComparison}
                  summary={line}
                  accordionName={`trips-${venue._id}`}
                  onModeSelect={isCreator || viewerId === route.participantId
                    ? (choice) => onModeSelect(route.participantId, choice) : undefined}
                  onRoutePreview={person && onRoutePreview ? (choice) => onRoutePreview(route.participantId, choice) : undefined}
                  previewedModes={previewedModes[route.participantId]}
                  directions={person && destination ? { origin: person, destination } : undefined}
                />
              ) : <div className="venue-detail__plain-trip">{line}</div>}
            </li>
          );
        })}
      </ul>
      <div className="venue-detail__actions">
        {mapsUrl && <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="venue-detail__maps">Open in Maps</a>}
        {viewerId && (
          <button type="button" className="btn btn-secondary venue-detail__vote" onClick={onVote}
            aria-pressed={voted} disabled={busy || voting}>
            {voted ? <>Voted <span className="venue-detail__vote-undo">Undo</span></> : "Vote"}
            {votes > 0 && <span className="venue-detail__votes" aria-label={`${votes} votes`}>{votes}</span>}
          </button>
        )}
        {isCreator && <button type="button" className="btn btn-primary" onClick={onLock} disabled={busy || voting}>Lock meetup</button>}
      </div>
      {usesOsrm && <OpenStreetMapCredit destination={destination} />}
    </section>
  );
}
