/** Human-readable origin line for participant lists. */
export function getOriginMainLine(participant: {
  hasOrigin: boolean;
  originFormattedAddress?: string;
  originLabel?: string;
}): string {
  if (!participant.hasOrigin) return "Waiting for location";
  return (
    participant.originFormattedAddress ??
    participant.originLabel ??
    "Location set"
  );
}

/** Small badge for GPS / map-pinned origins. */
export function getOriginBadge(originDisplayName?: string): string | null {
  if (!originDisplayName) return null;
  const lower = originDisplayName.toLowerCase();
  if (lower === "current location") return "Current location";
  if (lower === "pinned location" || lower.startsWith("pinned location")) {
    return "Pinned location";
  }
  return null;
}
