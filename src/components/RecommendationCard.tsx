"use client";

import { SourceBadge, type DataSourceKind } from "./SourceBadge";
import type { MobilityOptionView } from "./MobilityComparison";
import { travelModeLabel } from "@/lib/travelModes";
import { TravelModeChoices, type TravelComparison } from "./TravelModeChoices";
import { getTripOverride, summarizeTrips } from "../../convex/lib/scoring/selectedTrips";

type Route = {
  participantId?: string;
  displayName: string;
  totalDurationSec: number;
  summaryLabel: string;
  primaryTravelMode?: string;
  selectedTravelMode?: string;
  travelComparison?: TravelComparison;
  dataSource?: string;
  legs?: Array<{ mode: string; description: string; durationSec: number }>;
  mobilityOptions?: MobilityOptionView[];
};

export type Recommendation = {
  _id: string;
  venueName: string;
  formattedAddress?: string;
  neighbourhood?: string;
  explanationShort: string;
  diversityTag: string;
  rank: number;
  venueRating?: number;
  userRatingCount?: number;
  primaryType?: string;
  sourceFetchedAt: number;
  dataSource: string;
  venueLat?: number;
  venueLng?: number;
  googleMapsUri?: string;
  scoreBreakdown: {
    combinedTravelMinutes: number;
    maxIndividualTravelMinutes: number;
    timeImbalanceMinutes: number;
  };
  routes: Route[];
};

type Props = {
  rec: Recommendation;
  voteCount?: number;
  selected?: boolean;
  compareCommutes?: boolean;
  onSelect?: () => void;
  onVote?: () => void;
  onLock?: () => void;
  locking?: boolean;
};

function formatMin(sec: number) {
  return Math.round(sec / 60);
}

function typeLabel(primaryType?: string, neighbourhood?: string): string {
  if (primaryType) return primaryType.replace(/_/g, " ");
  return neighbourhood ?? "";
}

function tagLabel(tag: string): string {
  const map: Record<string, string> = {
    balanced: "Best balanced",
    fastest: "Shortest total travel",
    fairest: "Fair commute",
    cheapest: "Lowest cost",
    best_venue: "Best rated",
    metro: "Metro friendly",
  };
  return map[tag] ?? tag.replace("_", " ");
}

export function RecommendationCard({
  rec,
  voteCount = 0,
  selected,
  compareCommutes = false,
  onSelect,
  onVote,
  onLock,
  locking,
}: Props) {
  const chosenTrips = rec.routes.map((route) => {
    const override = getTripOverride(route);
    return {
      route,
      minutes: formatMin(override?.durationSec ?? route.totalDurationSec),
      mode: override?.mode ?? route.primaryTravelMode,
      changed: Boolean(override),
    };
  });
  const { total: totalMin, longest: maxMin, gap: imbalance } = chosenTrips.some(({ changed }) => changed)
    ? summarizeTrips(chosenTrips.map(({ minutes }) => minutes))
    : {
      total: rec.scoreBreakdown.combinedTravelMinutes,
      longest: rec.scoreBreakdown.maxIndividualTravelMinutes,
      gap: rec.scoreBreakdown.timeImbalanceMinutes,
    };
  const area = rec.neighbourhood ?? rec.formattedAddress?.split(",")[0];
  const venueSource = (rec.dataSource ?? "live") as DataSourceKind;

  const uber = rec.routes[0]?.mobilityOptions?.find((m) => m.provider === "uber");
  const ola = rec.routes[0]?.mobilityOptions?.find((m) => m.provider === "ola");
  const rapido = rec.routes[0]?.mobilityOptions?.find((m) => m.provider === "rapido");
  const mapsUrl =
    rec.googleMapsUri ??
    (rec.venueLat != null && rec.venueLng != null
      ? `https://www.google.com/maps/dir/?api=1&destination=${rec.venueLat},${rec.venueLng}`
      : undefined);

  return (
    <article
      className={`card rec-card ${selected ? "card--selected" : ""}`}
      onClick={onSelect}
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={(e) => {
        if (onSelect && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="rec-card__header">
        <div>
          {(!compareCommutes || rec.rank === 1) && (
            <span className="chip">{compareCommutes ? "Recommended" : tagLabel(rec.diversityTag)}</span>
          )}
          <SourceBadge
            kind={venueSource}
            detail={
              venueSource === "estimated"
                ? "route estimates"
                : venueSource === "mock"
                  ? "labeled mock"
                  : "Places"
            }
            className="source-badge-inline"
          />
          <h2 className="rec-card__title">{rec.venueName}</h2>
          <p className="rec-card__meta">
            {area && <>{area} · </>}
            {typeLabel(rec.primaryType)}
            {rec.venueRating != null && (
              <> · ★ {rec.venueRating.toFixed(1)}</>
            )}
          </p>
        </div>
        <span className="chip" style={{ background: "var(--surface-muted)", color: "var(--text-secondary)" }}>
          #{rec.rank}
        </span>
      </div>

      <dl className="rec-card__stats">
        <dt>Longest commute</dt>
        <dd>
          <strong>{maxMin} min</strong>
        </dd>
        <dt>Total group travel</dt>
        <dd>{totalMin} min</dd>
        <dt>Commute gap</dt>
        <dd>{imbalance} min</dd>
        {voteCount > 0 && (
          <>
            <dt>Votes</dt>
            <dd>{voteCount}</dd>
          </>
        )}
      </dl>

      {rec.routes.length > 0 && (
        <ul
          className="muted"
          style={{
            fontSize: "0.8125rem",
            listStyle: "none",
            marginBottom: "0.5rem",
          }}
        >
          {chosenTrips.map(({ route: r, minutes, mode, changed }) => (
            <li key={r.participantId ?? r.displayName} style={{ marginBottom: "0.2rem" }}>
              <strong>{r.displayName}</strong> —{" "}
              {minutes} min
              <span className="participant-row__badge" style={{ marginLeft: "0.35rem" }}>
                {travelModeLabel(mode) ?? r.summaryLabel}{r.dataSource === "mock" && mode ? " · sample" : ""}
              </span>
              {r.travelComparison && (
                <TravelModeChoices personName={r.displayName} comparison={r.travelComparison}
                  suggestedMode={r.primaryTravelMode} selectedMode={mode} />
              )}
              {!changed && mode === "TRANSIT" && r.dataSource === "live" && r.legs && r.legs.length > 1 && (
                <details className="rec-card__transit" onClick={(event) => event.stopPropagation()}>
                  <summary>Bus / metro details</summary>
                  <ul>
                    {r.legs.map((leg, index) => (
                      <li key={`${leg.mode}-${index}`}>{leg.description} · {formatMin(leg.durationSec)} min</li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="rec-card__actions" onClick={(e) => e.stopPropagation()}>
        {mapsUrl && (
          <a className="btn btn-secondary btn-sm" href={mapsUrl} target="_blank" rel="noopener noreferrer">
            Open in Google Maps
          </a>
        )}
        {onSelect && (
          <button type="button" className="btn btn-secondary btn-sm" aria-label={`Show ${rec.venueName} on map`} onClick={onSelect}>
            View on map
          </button>
        )}
        {uber?.bookingUrl && (
          <a className="btn btn-ghost btn-sm" href={uber.bookingUrl} target="_blank" rel="noopener noreferrer">
            Uber
          </a>
        )}
        {ola?.bookingUrl && (
          <a className="btn btn-ghost btn-sm" href={ola.bookingUrl} target="_blank" rel="noopener noreferrer">
            Ola
          </a>
        )}
        {rapido?.bookingUrl && (
          <a className="btn btn-ghost btn-sm" href={rapido.bookingUrl} target="_blank" rel="noopener noreferrer">
            Rapido
          </a>
        )}
        {onVote && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onVote}>
            Vote
          </button>
        )}
        {onLock && (
          <button type="button" className="btn btn-primary btn-sm" onClick={onLock} disabled={locking}>
            {locking ? "Locking…" : "Lock plan"}
          </button>
        )}
      </div>
    </article>
  );
}
