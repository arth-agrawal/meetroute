"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AppShell } from "@/components/AppShell";
import { RequiresConvex } from "@/components/RequiresConvex";
import { ConvexBanner } from "@/components/ConvexBanner";
import { OrganizerPeopleForm } from "@/components/OrganizerPeopleForm";
import { appPath } from "@/lib/paths";
import { getGuestId } from "@/lib/guest";

function NewPlanInner() {
  const params = useSearchParams();
  const example = params.get("example") === "1";
  const mock = params.get("mock") === "1";
  const editId = params.get("edit") as Id<"plans"> | null;
  const draft = useQuery(api.domain.plans.getOrganizerDraft,
    editId ? { planId: editId, guestId: getGuestId() } : "skip",
  );

  return (
    <AppShell
      backHref={appPath(editId ? `/plan/?id=${editId}` : "/")}
      backLabel={editId ? "Back to plan" : undefined}
    >
      <ConvexBanner />
      <h1 className="quick-plan-title">{editId ? "Edit plan" : "Where’s everyone starting?"}</h1>
      <p className="page-subtitle">Add 2–8 people in the same metro area. Include the city when searching.</p>
      {draft?.plan.status === "locked" && <p className="page-subtitle">Saving will reopen the plan and calculate new results.</p>}
      {mock && <p className="page-subtitle">This example uses labeled sample estimates.</p>}
      {editId && draft === undefined && <p className="muted">Loading your plan…</p>}
      {editId && draft === null && <p className="form-error">Only the organizer can edit this plan.</p>}
      {(!editId || draft) && <OrganizerPeopleForm key={editId ?? "new"} example={example} forceMockRoutes={mock} draft={draft ?? undefined} />}
    </AppShell>
  );
}

export default function NewPlanPage() {
  return (
    <Suspense fallback={<main className="app-main">Loading…</main>}>
      <RequiresConvex>
        <NewPlanInner />
      </RequiresConvex>
    </Suspense>
  );
}
