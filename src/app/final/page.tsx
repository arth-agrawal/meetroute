"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import Link from "next/link";
import { appPath } from "@/lib/paths";
import { getGuestId } from "@/lib/guest";
import { RequiresConvex } from "@/components/RequiresConvex";
import { TravelModeChoices } from "@/components/TravelModeChoices";
import { AppShell } from "@/components/AppShell";
import { SourceBadge, type DataSourceKind } from "@/components/SourceBadge";
import { travelModeLabel } from "@/lib/travelModes";
import { OpenStreetMapCredit } from "@/components/OpenStreetMapCredit";
import { fareLabel } from "@/lib/fareLabel";
import { estimateOuting, sumFares } from "../../../convex/lib/scoring/tripBudget";

function FinalView() {
  const searchParams = useSearchParams();
  const planId = searchParams.get("id") as Id<"plans"> | null;

  const finalPlan = useQuery(
    api.domain.recommendations.getFinalPlan,
    planId ? { planId, guestId: getGuestId() } : "skip",
  );
  const planDetails = useQuery(
    api.domain.plans.getById,
    planId ? { planId, guestId: getGuestId() } : "skip",
  );
  const canEdit = planDetails?.plan.rankingMode === "minmax" &&
    planDetails.participants.some((person) => person._id === planDetails.viewerParticipantId && person.isCreator);

  if (!planId) {
    return (
      <AppShell>
        <p>Missing plan.</p>
      </AppShell>
    );
  }

  if (finalPlan === undefined) {
    return (
      <AppShell>
        <p className="muted">Loading…</p>
      </AppShell>
    );
  }

  if (!finalPlan) {
    return (
      <AppShell>
        <p>No locked plan yet.</p>
        <Link href={appPath(`/plan/?id=${planId}`)}>Back to plan</Link>
      </AppShell>
    );
  }

  const when = new Date(finalPlan.scheduledAt).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const venueSource = (finalPlan.dataSource ?? "live") as DataSourceKind;
  const transport = sumFares(finalPlan.routes.map((route) => route.fare));
  const outing = estimateOuting(transport, finalPlan.venuePriceRangeInr, finalPlan.primaryType ?? "", finalPlan.routes.length);
  const cinema = finalPlan.primaryType === "movie_theater";
  const venueWebsite = cinema ? `https://www.google.com/search?q=${encodeURIComponent(
    `${finalPlan.venueName} ${finalPlan.formattedAddress ?? finalPlan.neighbourhood ?? ""} showtimes and tickets`,
  )}` : finalPlan.venueWebsiteUri;
  const mapsUrl =
    finalPlan.googleMapsUri ??
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(finalPlan.formattedAddress ?? finalPlan.venueName)}`;

  return (
    <AppShell title="Plan locked">
      <span className="chip">Locked</span>
      <SourceBadge kind={venueSource} detail="venue" />
      <h1 className="page-title" style={{ marginTop: "0.5rem" }}>
        {finalPlan.venueName}
      </h1>
      {finalPlan.formattedAddress && (
        <p className="page-subtitle">{finalPlan.formattedAddress}</p>
      )}
      {finalPlan.venueRating != null && <p className="muted">Venue rating {finalPlan.venueRating.toFixed(1)} / 5</p>}
      <p className="muted">{when}</p>
      <div className="venue-cost">
        <span>Group transport (one way) <strong>{transport ? fareLabel(transport) : "Fare unavailable"}</strong></span>
        {outing && <span>Estimated outing <strong>{fareLabel(outing)}</strong></span>}
      </div>

      <a
        className="btn btn-primary"
        style={{ marginTop: "0.75rem", display: "inline-flex" }}
        href={mapsUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open in Google Maps
      </a>
      {venueWebsite && (
        <a className="btn btn-secondary" style={{ marginLeft: "0.5rem" }}
          href={venueWebsite} target="_blank" rel="noopener noreferrer">
          {cinema ? "Find showtimes and tickets" : "Visit venue website"}
        </a>
      )}
      {canEdit && (
        <Link className="btn btn-secondary" style={{ marginLeft: "0.5rem" }} href={appPath(`/new/?edit=${planId}`)}>
          Edit plan
        </Link>
      )}

      <section style={{ marginTop: "1.25rem" }}>
        {finalPlan.routes.map((r, index) => (
          <article key={`${r.displayName}-${index}`} className="card">
            <h3 style={{ fontSize: "0.9375rem", fontWeight: 500 }}>
              {r.displayName} — {Math.round(r.totalDurationSec / 60)} min
            </h3>
            <p className="muted" style={{ fontSize: "0.8125rem" }}>
              {travelModeLabel(r.selectedTravelMode ?? r.primaryTravelMode) ?? r.summaryLabel}
              {r.fare && <> · {fareLabel(r.fare)}</>}
            </p>
            {r.travelComparison && (
              <TravelModeChoices personName={r.displayName} comparison={r.travelComparison}
                suggestedMode={r.primaryTravelMode} selectedMode={r.selectedTravelMode} />
            )}
            {r.legs.map((leg, i) => (
              <div className="route-leg" key={i}>
                <span>{leg.mode}</span>
                <span>
                  {leg.description} — {Math.round(leg.durationSec / 60)} min
                </span>
              </div>
            ))}
            {r.mobilityOptions && r.mobilityOptions.length > 0 && (
              <div className="mobility-row">
                {r.mobilityOptions.map((m) =>
                  m.bookingUrl ? (
                    <a
                      key={m.provider}
                      className="btn btn-ghost btn-sm"
                      href={m.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {m.label}
                    </a>
                  ) : null,
                )}
              </div>
            )}
          </article>
        ))}
      </section>
      {finalPlan.routes.some((route) => route.travelComparison?.modes.some(({ source }) => source === "osrm"))
        && <OpenStreetMapCredit />}

      <Link href={appPath("/")} className="btn btn-secondary" style={{ marginTop: "1rem" }}>
        Start another plan
      </Link>
    </AppShell>
  );
}

export default function FinalPage() {
  return (
    <Suspense fallback={<main className="app-main">Loading…</main>}>
      <RequiresConvex>
        <FinalView />
      </RequiresConvex>
    </Suspense>
  );
}
