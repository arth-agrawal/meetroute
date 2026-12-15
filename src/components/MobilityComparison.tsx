"use client";

import { SourceBadge, type DataSourceKind } from "./SourceBadge";

export type MobilityOptionView = {
  provider: string;
  label: string;
  mode: string;
  durationMinutes: number;
  distanceKm: number;
  fareMinInr?: number;
  fareMaxInr?: number;
  fareType: string;
  bookingUrl?: string;
  bookingUrlType?: string;
  sourceFetchedAt: number;
  note?: string;
  dataSource: string;
};

type Props = {
  options: MobilityOptionView[];
  participantName: string;
};

function fareLabel(opt: MobilityOptionView): string {
  if (opt.fareType === "unavailable" || opt.fareMinInr == null) return "";
  if (opt.fareMinInr != null && opt.fareMaxInr != null) {
    return `₹${opt.fareMinInr}–${opt.fareMaxInr}`;
  }
  return "";
}

export function MobilityComparison({ options, participantName }: Props) {
  return (
    <div className="mobility-comparison">
      <p className="muted" style={{ fontSize: "0.85rem", marginBottom: "0.35rem" }}>
        Mobility options for {participantName}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {options.map((opt) => {
          const kind = (opt.dataSource ?? "unavailable") as DataSourceKind;
          const canBook = Boolean(opt.bookingUrl);
          return (
            <div
              key={`${opt.provider}-${opt.mode}`}
              className="card"
              style={{ padding: "0.65rem", margin: 0 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                <strong>{opt.label}</strong>
                <SourceBadge kind={kind} detail={opt.fareType === "estimated" ? "fare est." : undefined} />
              </div>
              <p className="muted" style={{ fontSize: "0.8rem", margin: "0.25rem 0" }}>
                {opt.durationMinutes} min · {opt.distanceKm} km
                {fareLabel(opt) ? ` · ${fareLabel(opt)}` : ""}
              </p>
              {opt.note && (
                <p className="muted" style={{ fontSize: "0.75rem" }}>
                  {opt.note}
                </p>
              )}
              {canBook ? (
                <a
                  className="btn btn-secondary"
                  style={{ marginTop: "0.35rem", display: "inline-flex", fontSize: "0.85rem" }}
                  href={opt.bookingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open {opt.label}
                </a>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ marginTop: "0.35rem", opacity: 0.5 }}
                  disabled
                  title={opt.note ?? "Booking link unavailable"}
                >
                  {opt.label} unavailable
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
