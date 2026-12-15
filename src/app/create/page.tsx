"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { getGuestId } from "@/lib/guest";
import { appPath } from "@/lib/paths";
import { ConvexBanner } from "@/components/ConvexBanner";
import { RequiresConvex } from "@/components/RequiresConvex";
import { AppShell } from "@/components/AppShell";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";
import { LandmarkPicker } from "@/components/LandmarkPicker";
import { defaultCategoryForMode } from "@/lib/categories";
import { newTripLimits, toTripLimits, TripLimitsPicker } from "@/components/TripLimitsPicker";
import { MAX_PERSON_NAME_LENGTH, validateTripLimits } from "../../../convex/lib/planningLimits";
import type { ActivityCategory } from "@/lib/categories";
import {
  PlaceSearchFilters,
  type PlaceSearchFiltersValue,
} from "@/components/PlaceSearchFilters";

const MODE_MAP = {
  movie: { mode: "movie" as const, activityType: "movie", label: "Movie night" },
  dine: { mode: "dine" as const, activityType: "cafe", label: "Eat or hang out" },
  meet: { mode: "meet" as const, activityType: "meetup", label: "Meetup" },
  shared_dest: {
    mode: "shared_dest" as const,
    activityType: "travel",
    label: "Travel together",
  },
};

function CreateWizard() {
  const searchParams = useSearchParams();
  const modeKey = (searchParams.get("mode") ?? "dine") as keyof typeof MODE_MAP;
  const isDinnerDemo = searchParams.get("demo") === "1";
  const isInvite = searchParams.get("invite") === "1";
  const config = MODE_MAP[modeKey] ?? MODE_MAP.dine;
  const router = useRouter();

  const createPlan = useMutation(api.domain.plans.create);
  const setOrigin = useMutation(api.domain.participants.setOrigin);

  const [step, setStep] = useState(1);
  const [planNote, setPlanNote] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("19:00");
  const [yourName, setYourName] = useState("");
  const [yourLocation, setYourLocation] = useState<LocationValue | undefined>();
  const [fairness, setFairness] = useState<"balanced" | "fastest" | "minmax">(
    isDinnerDemo ? "minmax" : "balanced",
  );
  const [tripLimits, setTripLimits] = useState(newTripLimits);
  const [maxTravelMin, setMaxTravelMin] = useState(60);
  const [searchFilters, setSearchFilters] = useState<PlaceSearchFiltersValue>({
    activityCategory: (isDinnerDemo
      ? "restaurant"
      : defaultCategoryForMode(config.mode)) as ActivityCategory,
    searchRadiusMeters: 8000,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    if (!yourName.trim()) {
      setError("Enter your name");
      setStep(2);
      return;
    }
    if (!yourLocation) {
      setError("Choose your starting location");
      setStep(2);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      validateTripLimits(toTripLimits(tripLimits));
      const guestId = getGuestId();
      const date = scheduledDate || new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
      const scheduledAt = new Date(`${date}T${scheduledTime}:00+05:30`).getTime();
      const useMinMax = fairness === "minmax" || isDinnerDemo;
      const preset = useMinMax
        ? "fairest"
        : fairness === "fastest"
          ? "fastest"
          : "balanced";

      const result = await createPlan({
        creatorName: yourName.trim(),
        mode: config.mode,
        activityType: useMinMax ? "restaurant" : config.activityType,
        activityCategory: useMinMax
          ? "restaurant"
          : searchFilters.activityCategory,
        activityQuery: searchFilters.activityQuery,
        activityDetail:
          planNote.trim() ||
          (useMinMax ? "Dinner" : undefined),
        scheduledAt: Number.isNaN(scheduledAt)
          ? Date.now() + 4 * 3600000
          : scheduledAt,
        guestId,
        preset,
        searchRadiusMeters: searchFilters.searchRadiusMeters,
        minVenueRating: searchFilters.minVenueRating,
        openNowOnly: searchFilters.openNowOnly,
        maxIndividualMinutes: maxTravelMin,
        demoProfile: useMinMax ? "dinner_minmax" : undefined,
      });

      await setOrigin({
        participantId: result.participantId,
        guestId,
        origin: {
          lat: yourLocation.lat,
          lng: yourLocation.lng,
          label: yourLocation.label,
          displayName: yourLocation.displayName,
          formattedAddress: yourLocation.formattedAddress,
          placeId: yourLocation.placeId,
        },
        ...toTripLimits(tripLimits),
        visibility: "algorithm_only",
      });

      router.push(
        appPath(`/plan/?id=${result.planId}&token=${result.inviteToken}`),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create plan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell
      title={isInvite ? "Invite friends" : config.label}
      backHref={appPath("/")}
    >
      <ConvexBanner />
      {isInvite && (
        <p className="page-subtitle">
          Create the plan as host, share your invite link from the plan page, and
          keep a separate read-only results link for sharing.           Guests can only edit
          their own location. Prefer entering everyone yourself?{" "}
          <Link href={appPath("/new/")}>Use the organizer form</Link>.
        </p>
      )}

      <div className="wizard-steps" aria-hidden>
        {[1, 2, 3].map((s) => (
          <div
            key={s}
            className={`wizard-step ${s < step ? "wizard-step--done" : ""} ${s === step ? "wizard-step--active" : ""}`}
          />
        ))}
      </div>

      {step === 1 && (
        <form
          className="card"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            setScheduledDate(String(fields.get("date") ?? ""));
            setScheduledTime(String(fields.get("time") || "19:00"));
            setStep(2);
          }}
        >
          <h2 className="page-title">Plan details</h2>
          <p className="page-subtitle">What is this meetup about?</p>

          <label className="label" htmlFor="plan-note">Plan name or note</label>
          <input
            id="plan-note"
            className="field"
            value={planNote}
            onChange={(e) => setPlanNote(e.target.value)}
            placeholder={`${config.label} with friends`}
          />

          <label className="label" htmlFor="plan-date">Date</label>
          <input
            id="plan-date"
            name="date"
            className="field"
            type="date"
            value={scheduledDate}
            onChange={(e) => setScheduledDate(e.target.value)}
          />

          <label className="label" htmlFor="plan-time">Time (IST)</label>
          <input
            id="plan-time"
            name="time"
            className="field"
            type="time"
            value={scheduledTime}
            onChange={(e) => setScheduledTime(e.target.value)}
          />

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%" }}
          >
            Continue
          </button>
        </form>
      )}

      {step === 2 && (
        <section className="card">
          <h2 className="page-title">Your details</h2>
          <label className="label" htmlFor="host-name">Your name</label>
          <input
            id="host-name"
            className="field"
            value={yourName}
            onChange={(e) => setYourName(e.target.value)}
            placeholder="Your name"
            autoComplete="given-name"
            maxLength={MAX_PERSON_NAME_LENGTH}
          />

          <LocationPicker key={yourLocation?.label ?? "search"} value={yourLocation} onChange={setYourLocation} />

          {isDinnerDemo && <details style={{ marginTop: "0.75rem" }}>
            <summary className="form-hint" style={{ cursor: "pointer" }}>
              Bengaluru sample landmarks
            </summary>
            <div style={{ marginTop: "0.5rem" }}>
              <LandmarkPicker value={yourLocation} onChange={setYourLocation} />
            </div>
          </details>}

          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setStep(1)}
            >
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => setStep(3)}
            >
              Continue
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="card">
          <h2 className="page-title">Preferences</h2>
          <p className="page-subtitle">How should we rank venues?</p>

          <TripLimitsPicker label="You" value={tripLimits} onChange={setTripLimits} />

          <label className="label">Fairness priority</label>
          <select
            className="field"
            value={fairness}
            onChange={(e) =>
              setFairness(e.target.value as "balanced" | "fastest" | "minmax")
            }
          >
            <option value="minmax">
              Balance group travel
            </option>
            <option value="balanced">Balanced for everyone</option>
            <option value="fastest">Shortest total travel time</option>
          </select>

          <label className="label">Max acceptable travel (minutes)</label>
          <input
            className="field"
            type="number"
            min={15}
            max={120}
            value={maxTravelMin}
            onChange={(e) => setMaxTravelMin(Number(e.target.value))}
          />

          {!isDinnerDemo && fairness !== "minmax" && (
            <PlaceSearchFilters
              value={searchFilters}
              onChange={setSearchFilters}
            />
          )}

          {error && <p className="form-error">{error}</p>}

          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setStep(2)}
            >
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={finish}
              disabled={loading}
            >
              {loading ? "Creating…" : "Create plan & find venues"}
            </button>
          </div>
        </section>
      )}
    </AppShell>
  );
}

export default function CreatePage() {
  return (
    <Suspense fallback={<main className="app-main">Loading…</main>}>
      <RequiresConvex>
        <CreateWizard />
      </RequiresConvex>
    </Suspense>
  );
}
