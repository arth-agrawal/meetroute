"use client";

type Props = {
  lat: number;
  lng: number;
  label?: string;
  height?: number;
};

/** Static embed map — no server key required. */
export function MapView({ lat, lng, label, height = 200 }: Props) {
  const q = encodeURIComponent(label ?? `${lat},${lng}`);
  const src = `https://www.google.com/maps?q=${q}&ll=${lat},${lng}&z=14&output=embed`;
  return (
    <iframe
      title={label ?? "Map"}
      className="map-view-embed"
      src={src}
      width="100%"
      height={height}
      style={{ border: 0, borderRadius: 8 }}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
    />
  );
}
