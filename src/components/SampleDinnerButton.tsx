"use client";

import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { api } from "../../convex/_generated/api";
import { getGuestId } from "@/lib/guest";
import { appPath } from "@/lib/paths";

type Props = {
  forceMockRoutes?: boolean;
  label?: string;
  className?: string;
  showTips?: boolean;
};

export function SampleDinnerButton({
  forceMockRoutes = false,
  label,
  className = "btn btn-primary",
  showTips = false,
}: Props) {
  const createSample = useMutation(api.domain.demo.createSampleDinnerDemo);
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setReady(true); }, []);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const result = await createSample({
        guestId: getGuestId(),
        forceMockRoutes,
      });
      router.push(
        appPath(`/plan/?id=${result.planId}&token=${result.inviteToken}${showTips ? "&tour=1" : ""}`),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start sample demo");
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className={className}
        onClick={start}
        disabled={!ready || loading}
        aria-busy={loading}
      >
        {loading
          ? "Preparing demo…"
          : (label ??
            (forceMockRoutes
              ? "Try labeled sample demo (mock routes)"
              : "Try 4-friend dinner demo"))}
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
