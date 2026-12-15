"use client";

import clsx from "clsx";

export type DataSourceKind = "live" | "estimated" | "mock" | "unavailable";

const LABELS: Record<DataSourceKind, string> = {
  live: "LIVE",
  estimated: "ESTIMATED",
  mock: "MOCK",
  unavailable: "UNAVAILABLE",
};

type Props = {
  kind: DataSourceKind;
  detail?: string;
  fetchedAt?: number;
  className?: string;
};

export function SourceBadge({ kind, detail, fetchedAt, className }: Props) {
  const age =
    fetchedAt != null
      ? `${Math.max(0, Math.round((Date.now() - fetchedAt) / 60000))} min ago`
      : undefined;

  return (
    <span
      className={clsx("source-badge", `source-badge--${kind}`, className)}
      title={detail}
    >
      {LABELS[kind]}
      {detail ? ` · ${detail}` : ""}
      {age ? ` · fetched ${age}` : ""}
    </span>
  );
}

export function formatFreshness(fetchedAt: number): string {
  const mins = Math.max(0, Math.round((Date.now() - fetchedAt) / 60000));
  if (mins < 1) return "just now";
  return `${mins} min ago`;
}
