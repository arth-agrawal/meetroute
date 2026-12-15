"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../../convex/_generated/api";
import { getGuestId } from "@/lib/guest";
import { appPath } from "@/lib/paths";
import { RequiresConvex } from "@/components/RequiresConvex";
import { AppShell } from "@/components/AppShell";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";
import { newTripLimits, toTripLimits, TripLimitsPicker } from "@/components/TripLimitsPicker";
import { MAX_PERSON_NAME_LENGTH, validateTripLimits } from "../../../convex/lib/planningLimits";

function JoinForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const router = useRouter();
  const guestId = getGuestId();

  const preview = useQuery(
    api.domain.plans.getByInvite,
    token ? { inviteToken: token, guestId } : "skip",
  );

  const join = useMutation(api.domain.participants.join);
  const [nameDraft, setNameDraft] = useState<string>();
  const name = nameDraft ?? preview?.participants.find((p) => p._id === preview.viewerParticipantId)?.displayName ?? "";
  const [location, setLocation] = useState<LocationValue | undefined>();
  const [tripLimits, setTripLimits] = useState(newTripLimits);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      setError("Invalid invite link");
      return;
    }
    if (!name.trim()) {
      setError("Enter your name");
      return;
    }
    if (!location) {
      setError("Choose your starting location");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      validateTripLimits(toTripLimits(tripLimits));
      const result = await join({
        inviteToken: token,
        displayName: name.trim(),
        guestId,
        origin: {
          lat: location.lat,
          lng: location.lng,
          label: location.label,
          displayName: location.displayName,
          formattedAddress: location.formattedAddress,
          placeId: location.placeId,
        },
        ...toTripLimits(tripLimits),
      });
      router.push(appPath(`/plan/?id=${result.planId}&token=${token}`));
    } catch (err) {
      setError(err instanceof ConvexError && typeof err.data === "string"
        ? err.data : "Couldn’t join the meetup. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <AppShell title="Join plan">
        <p className="form-error">Missing invite token in the link.</p>
      </AppShell>
    );
  }

  if (preview === undefined) {
    return (
      <AppShell title="Join plan">
        <p className="muted">Loading invite…</p>
      </AppShell>
    );
  }

  if (preview === null) {
    return (
      <AppShell title="Join plan">
        <p className="form-error">This invite link is invalid or expired.</p>
      </AppShell>
    );
  }

  return (
    <AppShell title="Join plan">
      <section className="card" style={{ marginBottom: "0.75rem" }}>
        <p className="muted">You&apos;re invited by</p>
        <p className="page-title" style={{ marginTop: "0.15rem" }}>
          {preview.plan.creatorName}
        </p>
        <p className="page-subtitle" style={{ marginBottom: 0 }}>
          {preview.plan.activityType} · {new Date(preview.plan.scheduledAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
        </p>
      </section>

      <form onSubmit={handleSubmit} className="card">
        <label className="label" htmlFor="join-name">Your name</label>
        <input
          id="join-name"
          className="field"
          value={name}
          onChange={(e) => setNameDraft(e.target.value)}
          placeholder="Enter your name"
          autoComplete="given-name"
          maxLength={MAX_PERSON_NAME_LENGTH}
          required
        />

        <LocationPicker key={location?.label ?? "search"} value={location} onChange={setLocation} />

        <TripLimitsPicker label="You" value={tripLimits} onChange={setTripLimits} />

        {error && <p className="form-error" role="alert">{error}</p>}

        <button
          type="submit"
          className="btn btn-primary"
          style={{ width: "100%", marginTop: "0.5rem" }}
          disabled={loading}
        >
          {loading ? "Joining…" : "Join and share location"}
        </button>
      </form>
    </AppShell>
  );
}

export default function JoinPage() {
  return (
    <Suspense fallback={<main className="app-main">Loading…</main>}>
      <RequiresConvex>
        <JoinForm />
      </RequiresConvex>
    </Suspense>
  );
}
