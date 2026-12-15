"use client";

import { useQuery } from "convex/react";
import { useId } from "react";
import { api } from "../../convex/_generated/api";
import type { LocationValue } from "./LocationPicker";

type Props = {
  value?: LocationValue;
  onChange: (loc: LocationValue | undefined) => void;
  label?: string;
  compact?: boolean;
};

export function LandmarkPicker({ value, onChange, label = "Starting landmark", compact = false }: Props) {
  const fieldId = useId();
  const landmarks = useQuery(api.domain.demo.listLandmarks);

  if (landmarks === undefined) {
    return <p className="form-hint">Loading Bengaluru landmarks…</p>;
  }

  const selectedLandmark = landmarks.find((landmark) => landmark.id === value?.placeId);
  return (
    <div className="landmark-picker">
      <label className={compact ? "visually-hidden" : "label"} htmlFor={fieldId}>{label}</label>
      <select
        id={fieldId}
        className="field"
        value={selectedLandmark?.id ?? (value ? "custom-location" : "")}
        onChange={(e) => {
          const id = e.target.value;
          if (!id) {
            onChange(undefined);
            return;
          }
          const landmark = landmarks.find((l) => l.id === id);
          if (!landmark) return;
          onChange({
            lat: landmark.lat,
            lng: landmark.lng,
            placeId: landmark.id,
            displayName: landmark.name,
            formattedAddress: landmark.area,
            label: `${landmark.name}, ${landmark.area}`,
          });
        }}
      >
        <option value="">Choose a landmark…</option>
        {value && !selectedLandmark && (
          <option value="custom-location">{value.displayName ?? value.label}</option>
        )}
        {landmarks.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name} — {l.area}
          </option>
        ))}
      </select>
      {!compact && <p className="form-hint">Verified Bengaluru landmarks.</p>}
    </div>
  );
}
