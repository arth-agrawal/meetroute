"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AppShell } from "@/components/AppShell";
import { RequiresConvex } from "@/components/RequiresConvex";
import { RecommendationCard } from "@/components/RecommendationCard";
import { TripComparison } from "@/components/TripComparison";
import { SourceBadge } from "@/components/SourceBadge";
import { OpenStreetMapCredit } from "@/components/OpenStreetMapCredit";

function ShareInner() {
  const params = useSearchParams();
  const shareToken = params.get("token") ?? "";

  const planData = useQuery(
    api.domain.plans.getByShareToken,
    shareToken ? { shareToken } : "skip",
  );

  const planId = planData?.plan._id as Id<"plans"> | undefined;
  const recommendations = useQuery(
    api.domain.recommendations.listByPlan,
    planId ? { planId } : "skip",
  );

  const dataLabel = useMemo(() => {
    const src = recommendations?.[0]?.dataSource;
    if (src === "mock" || planData?.plan.dataSourceHint === "mock") return "MOCK";
    if (src === "estimated") return "ESTIMATED";
    if (src === "live") return "LIVE";
    return planData?.plan.dataSourceHint?.toUpperCase();
  }, [planData, recommendations]);

  if (!shareToken) {
    return (
      <AppShell title="Shared results">
        <p className="form-error">Missing share token.</p>
      </AppShell>
    );
  }

  if (planData === undefined) {
    return (
      <AppShell title="Shared results">
        <p className="muted">Loading…</p>
      </AppShell>
    );
  }

  if (planData === null) {
    return (
      <AppShell title="Shared results">
        <p className="form-error">This share link is invalid or expired.</p>
      </AppShell>
    );
  }

  return (
    <AppShell title="Shared results" wide>
      <p className="page-subtitle">
        {planData.plan.activityDetail || planData.plan.activityType} · hosted by{" "}
        {planData.plan.creatorName}
        {dataLabel && (
          <>
            {" "}
            <SourceBadge
              kind={
                dataLabel === "MOCK"
                  ? "mock"
                  : dataLabel === "LIVE"
                    ? "live"
                    : "estimated"
              }
            />
          </>
        )}
      </p>
      <p className="form-hint">
        Read-only view — exact starting addresses are hidden. Areas shown are
        approximate.
      </p>

      <section className="card" style={{ marginBottom: "0.75rem" }}>
        <h3 className="label" style={{ textTransform: "none" }}>
          Who&apos;s in
        </h3>
        <ul style={{ listStyle: "none" }}>
          {planData.participants.map((p) => (
            <li key={p._id} className="participant-row">
              <strong>{p.displayName}</strong>
              {p.isCreator && <span className="muted"> · host</span>}
              <div className="participant-row__location">
                <span className="participant-row__address">
                  {p.hasOrigin
                    ? p.areaLabel ?? "Location set"
                    : "Waiting for location"}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {recommendations === undefined && (
        <p className="muted">Loading recommendations…</p>
      )}
      {recommendations?.length === 0 && (
        <p className="muted">Results are not ready yet.</p>
      )}
      {recommendations && <TripComparison options={recommendations} />}
      {recommendations?.map((rec) => (
        <RecommendationCard key={rec._id} rec={rec} />
      ))}
      {recommendations?.some(({ routes }) => routes.some((route) =>
        route.travelComparison?.modes.some(({ source }) => source === "osrm"),
      )) && <OpenStreetMapCredit />}
    </AppShell>
  );
}

export default function SharePage() {
  return (
    <Suspense fallback={<main className="app-main">Loading…</main>}>
      <RequiresConvex>
        <ShareInner />
      </RequiresConvex>
    </Suspense>
  );
}
