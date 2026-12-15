"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { getGuestId } from "@/lib/guest";
import { appPath, absoluteAppUrl } from "@/lib/paths";
import type { ActivityCategory } from "@/lib/categories";
import { ConvexBanner } from "@/components/ConvexBanner";
import { VenueDetails } from "@/components/VenueDetails";
import { TripComparison } from "@/components/TripComparison";
import { RequiresConvex } from "@/components/RequiresConvex";
import { AppShell } from "@/components/AppShell";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";
import {
  PlaceSearchFilters,
  type PlaceSearchFiltersValue,
} from "@/components/PlaceSearchFilters";
import { MeetRouteMap } from "@/components/MeetRouteMap";
import { MapReveal } from "@/components/MapReveal";
import { RouteSearchDemo } from "@/components/RouteSearchDemo";
import { ResultsTip, type ResultsTipStep } from "@/components/ResultsTip";
import { SampleDinnerButton } from "@/components/SampleDinnerButton";
import { LandmarkPicker } from "@/components/LandmarkPicker";
import { getOriginBadge, getOriginMainLine } from "@/lib/participantLocation";
import { getTripOverride } from "../../../convex/lib/scoring/selectedTrips";
import { MAX_PERSON_NAME_LENGTH, meetupModeExclusion } from "../../../convex/lib/planningLimits";

function traceKey(venue: string, person: string, mode: string) {
  return `${venue}:${person}:${mode}`;
}

const PRESETS = [
  "balanced",
  "fastest",
  "fairest",
  "cheapest",
  "metro_friendly",
  "best_venue",
  "least_hassle",
] as const;
const TIPS_SEEN_KEY = "meetroute-results-tips-seen";

function PlanView() {
  const searchParams = useSearchParams();
  const planId = searchParams.get("id") as Id<"plans"> | null;
  const inviteFromUrl = searchParams.get("token") ?? "";
  const shareFromUrl = searchParams.get("share") ?? "";
  const demoTips = searchParams.get("tour") === "1";
  const router = useRouter();
  const guestId = getGuestId();

  const planData = useQuery(
    api.domain.plans.getById,
    planId ? { planId, guestId } : "skip",
  );

  const recommendations = useQuery(
    api.domain.recommendations.listByPlan,
    planId && planData?.plan.status !== "collecting" ? { planId, guestId } : "skip",
  );

  const voteSummary = useQuery(
    api.domain.votes.summary,
    planId ? { planId, guestId } : "skip",
  );

  const setOrigin = useMutation(api.domain.participants.setOrigin);
  const rename = useMutation(api.domain.participants.rename);
  const requestRecs = useMutation(api.domain.plans.requestRecommendations);
  const updatePreset = useMutation(api.domain.plans.updatePreset);
  const updateSearchSettings = useMutation(api.domain.plans.updateSearchSettings);
  const castVote = useMutation(api.domain.votes.cast);
  const lockPlan = useMutation(api.domain.plans.lockPlan);
  const ensureShareToken = useMutation(api.domain.plans.ensureShareToken);
  const loadRoute = useAction(api.domain.routeTrace.load);
  const setTravelMode = useMutation(api.domain.recommendations.setTravelMode).withOptimisticUpdate(
    (store, args) => {
      const queryArgs = { planId: args.planId, guestId: args.guestId };
      const venues = store.getQuery(api.domain.recommendations.listByPlan, queryArgs);
      if (!venues) return;
      store.setQuery(api.domain.recommendations.listByPlan, queryArgs, venues.map((venue) =>
        venue._id === args.recommendationId
          ? { ...venue, routes: venue.routes.map((route) => route.participantId === args.participantId
            ? { ...route, selectedTravelMode: args.mode }
            : route) }
          : venue,
      ));
    },
  );

  const [pendingLocation, setPendingLocation] = useState<LocationValue | undefined>();
  const [searchFilters, setSearchFilters] = useState<PlaceSearchFiltersValue | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingTrips, setPendingTrips] = useState(0);
  const [voting, setVoting] = useState(false);
  const [nameDraft, setNameDraft] = useState<string>();
  const [selectedRecId, setSelectedRecId] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, Record<string, string[]>>>({});
  const [geometries, setGeometries] = useState<Record<string, string>>({});
  const [tipStep, setTipStep] = useState<ResultsTipStep | null>(null);
  const [focusTip, setFocusTip] = useState(false);
  const tipsButton = useRef<HTMLButtonElement>(null);
  const initializedTipsForPlan = useRef<string | null>(null);
  const loadingTraces = useRef(new Set<string>());

  const isLocked = planData?.plan.status === "locked";
  useEffect(() => {
    if (isLocked && planId) router.replace(appPath(`/final/?id=${planId}`));
  }, [isLocked, planId, router]);

  const inviteToken = planData?.plan.inviteToken ?? inviteFromUrl;
  const inviteUrl = useMemo(() => {
    if (typeof window === "undefined" || !inviteToken) return "";
    return absoluteAppUrl(`/join/?token=${inviteToken}`);
  }, [inviteToken]);

  const shareToken = planData?.plan.shareToken ?? shareFromUrl;
  const shareUrl = useMemo(() => {
    if (typeof window === "undefined" || !shareToken) return "";
    return absoluteAppUrl(`/share/?token=${shareToken}`);
  }, [shareToken]);

  const voteCounts = useMemo(() => {
    const m = new Map<string, number>();
    voteSummary?.forEach((v) => m.set(v.recommendationId, v.voteCount));
    return m;
  }, [voteSummary]);

  const viewerId = planData?.viewerParticipantId;
  const viewer = planData?.participants.find((p) => p._id === viewerId);
  const hasOrigin = planData?.participants.find((p) => p._id === viewerId)?.hasOrigin ?? false;
  const isCreator = planData?.participants.find((p) => p._id === viewerId)?.isCreator ?? false;
  const showResults =
    planData?.plan.status === "computing" || planData?.plan.status === "ready";

  const filters: PlaceSearchFiltersValue = searchFilters ?? {
    activityCategory: (planData?.plan.activityCategory ?? "restaurant") as ActivityCategory,
    activityQuery: planData?.plan.activityQuery,
    searchRadiusMeters: planData?.plan.searchRadiusMeters ?? 8000,
    minVenueRating: planData?.plan.minVenueRating,
    openNowOnly: planData?.plan.openNowOnly,
  };

  const mapParticipants = useMemo(() => {
    if (!planData) return [];
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    return planData.participants
      .filter((p) => p.hasOrigin && p.originLat != null && p.originLng != null)
      .map((p, i) => ({
        id: p._id,
        name: p.displayName,
        lat: p.originLat!,
        lng: p.originLng!,
        letter: letters[i] ?? "?",
      }));
  }, [planData]);

  const mapVenues = useMemo(() => {
    if (!recommendations) return [];
    return recommendations
      .filter((r) => r.venueLat != null && r.venueLng != null)
      .map((r) => ({
        id: r._id,
        name: r.venueName,
        lat: r.venueLat!,
        lng: r.venueLng!,
        rank: r.rank,
      }));
  }, [recommendations]);

  const revealParticipants = useMemo(() =>
    mapParticipants.map((person, index) => ({ ...person, colorIndex: index })),
  [mapParticipants]);

  const revealVenues = useMemo(() => (recommendations ?? []).flatMap((rec) => {
    if (rec.venueLat == null || rec.venueLng == null) return [];
    return [{
      id: rec._id,
      name: rec.venueName,
      lat: rec.venueLat,
      lng: rec.venueLng,
      rank: rec.rank,
      routes: rec.routes.flatMap((route) => {
        const override = getTripOverride(route);
        const selected = override?.mode ?? route.primaryTravelMode ?? "";
        const previewModes = previews[rec._id]?.[route.participantId] ?? [];
        return [...new Set([selected, ...previewModes])].map((mode) => ({
          participantId: route.participantId,
          mode,
          preview: previewModes.includes(mode),
          encodedPolyline: geometries[traceKey(rec._id, route.participantId, mode)] ??
            (mode === route.primaryTravelMode && rec.dataSource !== "mock" && route.dataSource !== "mock"
              ? route.encodedPolyline : undefined),
        }));
      }),
    }];
  }), [recommendations, previews, geometries]);

  const olderTravelRules = recommendations?.some((venue) => venue.routes.some((route) => {
    const choice = getTripOverride(route);
    const mode = choice?.mode ?? route.primaryTravelMode;
    return mode && meetupModeExclusion(mode, choice?.durationSec ?? route.totalDurationSec);
  })) ?? false;
  const readyForTips = planData?.plan.status === "ready" && Boolean(recommendations?.length) && !olderTravelRules;
  const firstTip = revealVenues.length > 0 ? "map" : "venue";
  useEffect(() => {
    if (!readyForTips || !planId || initializedTipsForPlan.current === planId) return;
    initializedTipsForPlan.current = planId;
    let seen = false;
    try { seen = window.localStorage.getItem(TIPS_SEEN_KEY) === "true"; } catch { /* Tips still work. */ }
    setFocusTip(false);
    setTipStep(demoTips && !seen ? firstTip : null);
  }, [demoTips, firstTip, planId, readyForTips]);

  function dismissTips() {
    setTipStep(null);
    try { window.localStorage.setItem(TIPS_SEEN_KEY, "true"); } catch { /* Tips still work. */ }
    tipsButton.current?.focus({ preventScroll: true });
  }

  function nextTip() {
    if (tipStep === "trips") {
      dismissTips();
      return;
    }
    setFocusTip(true);
    setTipStep(tipStep === "map" ? "venue" : "trips");
  }

  const tip = tipStep && <ResultsTip step={tipStep} focus={focusTip} onNext={nextTip} onDismiss={dismissTips} />;

  const selectOnMap = useCallback((id: string | null) => {
    setSelectedRecId(id);
  }, []);

  const copyInvite = useCallback(() => {
    if (inviteUrl) navigator.clipboard.writeText(inviteUrl);
  }, [inviteUrl]);

  async function saveOrigin() {
    if (!viewerId || !pendingLocation || !planId) return;
    setBusy(true);
    setError(null);
    try {
      await setOrigin({
        participantId: viewerId,
        guestId,
        origin: {
          lat: pendingLocation.lat,
          lng: pendingLocation.lng,
          label: pendingLocation.label,
          displayName: pendingLocation.displayName,
          formattedAddress: pendingLocation.formattedAddress,
          placeId: pendingLocation.placeId,
        },
        visibility: "algorithm_only",
      });
      setPendingLocation(undefined);
      // Recalculate when the group already has enough locations.
      const readyAfter =
        (planData?.participants.filter((p) => p.hasOrigin || p._id === viewerId)
          .length ?? 0) >= 2;
      if (readyAfter && isCreator) {
        await requestRecs({ planId, guestId });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function copyShare() {
    if (!planId || !isCreator) return;
    let token = shareToken;
    if (!token) {
      const res = await ensureShareToken({ planId, guestId });
      token = res.shareToken;
    }
    const url = absoluteAppUrl(`/share/?token=${token}`);
    await navigator.clipboard.writeText(url);
  }

  async function compute() {
    if (!planId) return;
    setBusy(true);
    setError(null);
    try {
      if (isCreator) {
        await updateSearchSettings({ planId, guestId, ...filters });
      }
      await requestRecs({ planId, guestId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function changePreset(preset: (typeof PRESETS)[number]) {
    if (!planId || !isCreator) return;
    setBusy(true);
    try {
      await updatePreset({ planId, preset, guestId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function vote(recId: Id<"recommendations">) {
    if (!planId || !viewerId || !voteSummary || voting) return;
    const withdraw = voteSummary.some((entry) => entry.yours && entry.recommendationId === recId);
    setVoting(true);
    setError(null);
    try {
      await castVote({ planId, participantId: viewerId, recommendationId: recId, guestId, withdraw });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not vote");
    } finally {
      setVoting(false);
    }
  }

  async function saveName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!viewerId || !nameDraft?.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await rename({ participantId: viewerId, displayName: nameDraft, guestId });
      setNameDraft(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your name.");
    } finally {
      setBusy(false);
    }
  }

  async function changeTrip(recId: Id<"recommendations">, participantId: Id<"participants">, mode: string) {
    if (!planId) return;
    setPendingTrips((n) => n + 1);
    setError(null);
    try {
      await setTravelMode({ planId, recommendationId: recId, participantId, mode, guestId });
      requestTrace(recId, participantId, mode);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not switch travel mode");
    } finally {
      setPendingTrips((n) => n - 1);
    }
  }

  function requestTrace(recId: Id<"recommendations">, participantId: Id<"participants">, mode: string) {
    if (!planId) return;
    const venue = recommendations?.find(({ _id }) => _id === recId);
    const trip = venue?.routes.find((route) => route.participantId === participantId);
    const option = trip?.travelComparison?.modes.find((entry) => entry.mode === mode);
    const key = traceKey(recId, participantId, mode);
    if (!option || option.excluded || option.source === "mock" || option.source === "openrouteservice" ||
      geometries[key] || loadingTraces.current.has(key) ||
      (trip?.primaryTravelMode === mode && trip.encodedPolyline)) return;
    loadingTraces.current.add(key);
    void loadRoute({ planId, recommendationId: recId, participantId, guestId, mode })
      .then((path) => {
        if (path) setGeometries((previous) => ({ ...previous, [key]: path }));
      })
      .catch(() => { /* Keep the labeled diagram if street geometry is unavailable. */ })
      .finally(() => { loadingTraces.current.delete(key); });
  }

  function toggleRoutePreview(recId: Id<"recommendations">, participantId: Id<"participants">, mode: string) {
    const modes = previews[recId]?.[participantId] ?? [];
    if (!modes.includes(mode)) requestTrace(recId, participantId, mode);
    setPreviews((current) => {
      const previous = current[recId]?.[participantId] ?? [];
      return {
        ...current,
        [recId]: {
          ...current[recId],
          [participantId]: previous.includes(mode) ? previous.filter((entry) => entry !== mode) : [...previous, mode],
        },
      };
    });
  }

  async function lock(recId: Id<"recommendations">) {
    if (!planId) return;
    setBusy(true);
    setError(null);
    try {
      await lockPlan({ planId, recommendationId: recId, guestId });
      router.push(appPath(`/final/?id=${planId}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not lock the meetup");
    } finally {
      setBusy(false);
    }
  }

  if (!planId) {
    return (
      <AppShell>
        <p>Missing plan id.</p>
      </AppShell>
    );
  }

  if (planData === undefined) {
    return (
      <AppShell>
        <p className="muted">Loading plan…</p>
      </AppShell>
    );
  }

  if (planData === null) {
    return (
      <AppShell>
        <p className="form-error">Plan not found.</p>
      </AppShell>
    );
  }

  const { plan, participants, lastRunError } = planData;
  const isDinnerDemo = plan.demoProfile === "dinner_minmax";
  const canEditPlan = isCreator && plan.rankingMode === "minmax" && plan.status !== "computing";
  const googleRoutingDenied = lastRunError?.startsWith("Google Routes API error 403");

  if (isLocked) {
    return <AppShell><p className="muted">Opening locked meetup…</p></AppShell>;
  }

  const selectedVenueId = recommendations?.some((venue) => venue._id === selectedRecId) ? selectedRecId : null;
  const activeVenue = recommendations?.find((venue) => venue._id === selectedVenueId) ?? recommendations?.[0];
  const originsReady = participants.filter((p) => p.hasOrigin).length;

  const planDetails = (
    <details className="plan-details" open={!showResults && originsReady < 2}>
      <summary>People &amp; sharing <span>{originsReady}/{participants.length} ready</span></summary>
      <div className="plan-details__body">
        <section className="card" style={{ marginBottom: "0.75rem" }}>
          <h3 className="label" style={{ textTransform: "none", fontSize: "0.875rem" }}>
            Share
          </h3>
          <p className="muted" style={{ wordBreak: "break-all", fontSize: "0.8rem" }}>
            {inviteUrl || "…"}
          </p>
          <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: "0.5rem" }} onClick={copyInvite}>
            Copy invite link
          </button>
          {isCreator && (
            <>
              <p className="form-hint" style={{ marginTop: "0.75rem" }}>
                Read-only results link (hides exact starting addresses).
              </p>
              <p className="muted" style={{ wordBreak: "break-all", fontSize: "0.8rem" }}>
                {shareUrl || "Generate after first save"}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: "0.5rem" }}
                onClick={copyShare}
              >
                Copy results link
              </button>
            </>
          )}
        </section>

        <section className="card" style={{ marginBottom: "0.75rem" }}>
          <h3 className="label" style={{ textTransform: "none", fontSize: "0.875rem" }}>
            Participants ({originsReady}/{participants.length} ready)
          </h3>
          <ul style={{ listStyle: "none", fontSize: "0.875rem" }}>
            {participants.map((p) => {
              const badge = getOriginBadge(p.originDisplayName);
              const mainLine = getOriginMainLine(p);
              const ready = p.hasOrigin;
              return (
                <li key={p._id} className="participant-row">
                  <strong>{p.displayName}</strong>
                  {p.isCreator && <span className="muted"> · host</span>}
                  <span
                    className={`participant-row__badge ${ready ? "participant-row__badge--ready" : ""}`}
                  >
                    {ready ? "Ready" : "Waiting"}
                  </span>
                  <div className="participant-row__location">
                    <span className="participant-row__address">{mainLine}</span>
                    {badge && (
                      <span className="participant-row__badge">{badge}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {viewer && (nameDraft === undefined ? (
            <button type="button" className="btn-text plan-name-edit" onClick={() => setNameDraft(viewer.displayName)}>
              Edit my name
            </button>
          ) : (
            <form className="plan-name-edit plan-name-edit--form" onSubmit={saveName}>
              <label className="loc-field-label" htmlFor="plan-display-name">Your name</label>
              <div>
                <input className="field" id="plan-display-name" value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)} required maxLength={MAX_PERSON_NAME_LENGTH} />
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !nameDraft.trim()}>Save name</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNameDraft(undefined)}>Cancel</button>
              </div>
            </form>
          ))}
        </section>

        {isCreator && plan.status === "collecting" && plan.rankingMode !== "minmax" && (
          <section className="card" style={{ marginBottom: "0.75rem" }}>
            <h3 className="label" style={{ textTransform: "none", fontSize: "0.875rem" }}>
              Venue search (host only)
            </h3>
            <PlaceSearchFilters value={filters} onChange={setSearchFilters} />
          </section>
        )}
            {isCreator && showResults && plan.rankingMode !== "minmax" && (
              <div className="preset-row">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`preset-btn ${plan.groupSettings.preset === p ? "active" : ""}`}
                    onClick={() => changePreset(p)}
                    disabled={busy}
                  >
                    {p.replace("_", " ")}
                  </button>
                ))}
              </div>
            )}
      </div>

    </details>
  );

  return (
    <AppShell wide title="Group plan">
      <ConvexBanner />

      <div className="plan-heading">
        <h1>{showResults ? "Meeting spots" : "Your meetup"}</h1>
        <div className="plan-heading__actions">
          {readyForTips && <button type="button" className="btn btn-ghost btn-sm" ref={tipsButton}
            onClick={() => {
              if (tipStep) dismissTips();
              else {
                setFocusTip(true);
                setTipStep(firstTip);
              }
            }}>
            {tipStep ? "Hide tips" : "Show tips"}
          </button>}
          {canEditPlan && (
            <Link className="btn btn-secondary btn-sm" href={appPath(`/new/?edit=${plan._id}`)}>
              Edit plan
            </Link>
          )}
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {lastRunError && (
        <section className="card" style={{ borderColor: "#f9ab9d", marginBottom: "0.75rem" }}>
          <p className="form-error">
            {googleRoutingDenied
              ? "No routing service could estimate these trips. Try again or use the sample times."
              : lastRunError.startsWith("Google Places API error")
                ? "Live place search is unavailable right now. Try again or open the sample demo."
                : lastRunError.split("\n")[0]}
          </p>
          {googleRoutingDenied && (
            <Link className="btn btn-secondary btn-sm" href={appPath(canEditPlan ? `/new/?edit=${plan._id}&mock=1` : "/new/?example=1&mock=1")}>
              Use sample estimates
            </Link>
          )}
          {(lastRunError.toLowerCase().includes("openrouteservice") ||
            lastRunError.toLowerCase().includes("mock")) && (
            <div style={{ marginTop: "0.65rem" }}>
              <p className="form-hint" style={{ marginBottom: "0.5rem" }}>
                Try the labeled sample dinner demo (mock route estimates) — no
                API key required.
              </p>
              <SampleDinnerButton forceMockRoutes className="btn btn-secondary btn-sm" />
            </div>
          )}
        </section>
      )}

      {!showResults && planDetails}

      {viewerId && !hasOrigin && (
        <section className="card" style={{ marginBottom: "0.75rem" }}>
          <h3 className="label" style={{ textTransform: "none", fontSize: "0.875rem" }}>
            Your starting location
          </h3>
          <LocationPicker key={pendingLocation?.label ?? "search"} value={pendingLocation} onChange={setPendingLocation} />
          {isDinnerDemo && <details style={{ marginTop: "0.5rem" }}>
            <summary className="form-hint" style={{ cursor: "pointer" }}>
              Bengaluru sample landmarks
            </summary>
            <LandmarkPicker value={pendingLocation} onChange={setPendingLocation} />
          </details>}
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%", marginTop: "0.75rem" }}
            onClick={saveOrigin}
            disabled={busy || !pendingLocation}
          >
            Save location
          </button>
        </section>
      )}

      {hasOrigin && plan.status === "collecting" && (
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: "100%", marginBottom: "1rem" }}
          onClick={compute}
          disabled={busy || originsReady < 2}
        >
          {originsReady < 2
            ? "Waiting for one more location…"
            : busy
              ? "Finding venues…"
              : isDinnerDemo
                ? "Find dinner options"
                : "Find live meetup options"}
        </button>
      )}

      {plan.status === "computing" && (
        <section className="card plan-progress" aria-live="polite">
          <strong>Finding places to meet</strong>
          <p className="muted">Comparing routes for {originsReady} people.</p>
        </section>
      )}

      {plan.status === "ready" && olderTravelRules && (
        <section className="card plan-progress">
          <h2>Refresh these meeting spots</h2>
          <p className="muted">These results used older travel options. Run the search again for the current travel rules.</p>
          {viewerId && <button type="button" className="btn btn-primary btn-sm" onClick={compute} disabled={busy}>
            Find updated spots
          </button>}
        </section>
      )}

      {plan.status === "ready" && activeVenue && !olderTravelRules && (
        <>
          <div className="meetup-results">
            {revealVenues.length ? (
              <MapReveal
                participants={revealParticipants}
                venues={revealVenues}
                selectedVenueId={selectedVenueId}
                onVenueSelect={selectOnMap}
                height={382}
                tip={tipStep === "map" ? tip : undefined}
              />
            ) : (
              <MeetRouteMap participants={mapParticipants} venues={mapVenues} height={300} />
            )}
            <VenueDetails
              key={activeVenue._id}
              venue={activeVenue}
              people={revealParticipants}
              viewerId={viewerId}
              isCreator={isCreator}
              votes={voteCounts.get(activeVenue._id) ?? 0}
              busy={busy || pendingTrips > 0}
              voting={voting || voteSummary === undefined}
              voted={voteSummary?.some((vote) => vote.yours && vote.recommendationId === activeVenue._id) ?? false}
              onModeSelect={(id, mode) => changeTrip(activeVenue._id, id, mode)}
              onRoutePreview={viewerId ? (id, mode) => toggleRoutePreview(activeVenue._id, id, mode) : undefined}
              previewedModes={previews[activeVenue._id]}
              onVote={() => vote(activeVenue._id)}
              onLock={() => lock(activeVenue._id)}
              venueTip={tipStep === "venue" ? tip : undefined}
              tripTip={tipStep === "trips" ? tip : undefined}
            />
          </div>
          <RouteSearchDemo />
          {recommendations && recommendations.length > 1 && (
            <details className="plan-details plan-compare">
              <summary>Compare all venues <span>{recommendations.length} venues</span></summary>
              <div className="plan-details__body">
                <TripComparison options={recommendations} onVenueSelect={selectOnMap} />
              </div>
            </details>
          )}
        </>
      )}
      {plan.status === "ready" && recommendations?.length === 0 && (
        <p className="muted">No venues found. Try a different starting point or activity.</p>
      )}

      {showResults && planDetails}
    </AppShell>
  );
}

export default function PlanPage() {
  return (
    <Suspense fallback={<main className="app-main">Loading…</main>}>
      <RequiresConvex>
        <PlanView />
      </RequiresConvex>
    </Suspense>
  );
}
