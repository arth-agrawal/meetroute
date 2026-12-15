"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { loadGoogleMaps, INDIA_CENTER, getGoogleMapsApiKey } from "@/lib/googleMaps";
import { decodePolyline } from "@/lib/polyline";
import { PERSON_COLORS, travelModeLabel } from "@/lib/travelModes";

export type RevealParticipant = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  colorIndex: number;
};

export type RevealRoute = {
  participantId: string;
  encodedPolyline?: string;
  mode: string;
  preview: boolean;
};

export type RevealVenue = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  rank: number;
  routes: RevealRoute[];
};

type Phase = "start" | "explore" | "connect" | "find";

type Props = {
  participants: RevealParticipant[];
  venues: RevealVenue[];
  selectedVenueId?: string | null;
  onVenueSelect: (id: string | null) => void;
  height?: number;
  tip?: ReactNode;
};

const PHASES: Phase[] = ["start", "explore", "connect", "find"];
const STEP_LABELS: Record<Phase, string> = {
  start: "Starting points", explore: "Trace routes", connect: "Compare spots", find: "Choose a spot",
};
const PIN_OFFSETS = [
  [0, 0],
  ...[36, 64, 92].flatMap((radius) => Array.from({ length: 8 }, (_, index) => {
    const angle = index * Math.PI / 4;
    return [Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle))];
  })),
];
const MODE_COLORS: Record<string, string> = {
  DRIVE: "#0069dc", TRANSIT: "#6550c9", WALK: "#117c60", TWO_WHEELER: "#bd5b12",
};
const MODE_CURVES: Record<string, number> = { DRIVE: 0.12, TRANSIT: 0.29, WALK: -0.24, TWO_WHEELER: -0.09 };
const MAP_STYLES = [
  { featureType: "poi.business", stylers: [{ visibility: "off" }] },
  { featureType: "transit", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#cfe6f7" }] },
  { featureType: "landscape", elementType: "geometry", stylers: [{ color: "#f3f5f4" }] },
];

function personPin(person: RevealParticipant) {
  const initials = person.name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join("");
  return initials.toUpperCase() || "?";
}

function mapPixels({ lat, lng }: google.maps.LatLngLiteral, zoom: number) {
  const size = 256 * 2 ** zoom;
  const sinLat = Math.min(0.9999, Math.max(-0.9999, Math.sin(lat * Math.PI / 180)));
  return { x: size * (lng + 180) / 360, y: size * (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) };
}

function schematicRoute(from: google.maps.LatLngLiteral, to: google.maps.LatLngLiteral, mode: string) {
  const lat = to.lat - from.lat;
  const lng = to.lng - from.lng;
  const bend = MODE_CURVES[mode] ?? 0;
  return Array.from({ length: 17 }, (_, index) => {
    const t = index / 16;
    const offset = Math.sin(Math.PI * t) * bend;
    return { lat: from.lat + t * lat - offset * lng, lng: from.lng + t * lng + offset * lat };
  });
}

function visibleRoute(path: google.maps.LatLngLiteral[], fraction: number) {
  const progress = (path.length - 1) * fraction;
  const index = Math.floor(progress);
  const visible = path.slice(0, index + 1);
  const next = path[index + 1];
  if (next) {
    const from = path[index];
    const remainder = progress - index;
    visible.push({
      lat: from.lat + (next.lat - from.lat) * remainder,
      lng: from.lng + (next.lng - from.lng) * remainder,
    });
  }
  return visible;
}

export function MapReveal({
  participants,
  venues,
  selectedVenueId,
  onVenueSelect,
  height = 400,
  tip,
}: Props) {
  const apiKey = getGoogleMapsApiKey();
  const containerRef = useRef<HTMLDivElement>(null);
  const initialCenter = useRef(venues[0] ?? participants[0] ?? INDIA_CENTER);
  const fittedPoints = useRef("");
  const timers = useRef<number[]>([]);
  const routeLines = useRef<Array<{ line: google.maps.Polyline; path: google.maps.LatLngLiteral[] }>>([]);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(!apiKey);
  const [zoom, setZoom] = useState(12);
  const [phase, setPhase] = useState<Phase>("start");
  const [progress, setProgress] = useState(0);
  const [selectionProgress, setSelectionProgress] = useState(1);
  const [replayCount, setReplayCount] = useState(0);
  const selected = venues.find((venue) => venue.id === selectedVenueId) ?? venues[0];
  const routeSignature = selected?.routes.map((route) =>
    `${route.participantId}:${route.mode}:${route.preview}:${route.encodedPolyline ?? ""}`,
  ).join("|");

  const stopAnimation = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  }, []);

  useEffect(() => {
    if (!apiKey || !containerRef.current) return;
    let cancelled = false;
    loadGoogleMaps()
      .then(() => {
        if (!cancelled && containerRef.current) {
          setMap(new google.maps.Map(containerRef.current, {
            center: initialCenter.current,
            zoom: 12,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: true,
            clickableIcons: false,
            styles: MAP_STYLES,
          }));
        }
      })
      .catch(() => { if (!cancelled) setMapUnavailable(true); });
    return () => { cancelled = true; };
  }, [apiKey]);

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener("zoom_changed", () => setZoom(map.getZoom() ?? 12));
    return () => listener.remove();
  }, [map]);

  const fitAll = useCallback(() => {
    if (!map) return;
    const bounds = new google.maps.LatLngBounds();
    [...participants, ...venues].forEach(({ lat, lng }) => bounds.extend({ lat, lng }));
    if (!bounds.isEmpty()) map.fitBounds(bounds, 64);
  }, [map, participants, venues]);

  useEffect(() => {
    if (!map) return;
    const signature = [...participants, ...venues].map(({ lat, lng }) => `${lat},${lng}`).join("|");
    if (signature === fittedPoints.current) return;
    fittedPoints.current = signature;
    fitAll();
  }, [map, participants, venues, fitAll]);

  useEffect(() => {
    if (!map) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase("start");
    setProgress(0);
    function schedule(callback: () => void, delay: number) {
      timers.current.push(window.setTimeout(callback, delay));
    }
    if (reducedMotion) {
      schedule(() => setPhase("find"), 100);
    } else {
      for (let frame = 1; frame <= 10; frame++) {
        schedule(() => {
          setPhase("explore");
          setProgress(frame / 10);
        }, 475 + 125 * frame);
      }
      schedule(() => setPhase("connect"), 1900);
      schedule(() => setPhase("find"), 2800);
    }
    return stopAnimation;
  }, [map, replayCount, stopAnimation]);

  function showVenue(id: string) {
    stopAnimation();
    setPhase("find");
    onVenueSelect(id);
  }

  useEffect(() => {
    if (!selectedVenueId) return;
    stopAnimation();
    setPhase("find");
  }, [selectedVenueId, stopAnimation]);

  useEffect(() => {
    if (!map || !routeSignature || phase !== "find" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setSelectionProgress(0);
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      setSelectionProgress(step / 12);
      if (step === 12) window.clearInterval(timer);
    }, 34);
    return () => window.clearInterval(timer);
  }, [map, phase, routeSignature]);

  useEffect(() => {
    if (!map) return;
    const overlays: google.maps.Marker[] = [];
    const addMarker = (options: google.maps.MarkerOptions) => {
      const marker = new google.maps.Marker({ map, ...options });
      overlays.push(marker);
      return marker;
    };
    participants.forEach((person) => {
      addMarker({
        position: { lat: person.lat, lng: person.lng },
        title: person.name,
        label: { text: personPin(person), color: "#fff", fontWeight: "700", fontSize: "11px" },
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 13,
          fillColor: PERSON_COLORS[person.colorIndex % PERSON_COLORS.length],
          fillOpacity: 1,
          strokeColor: "#fff",
          strokeWeight: 2,
        },
        zIndex: 5,
      });
    });

    if (phase === "connect" || phase === "find") {
      const occupied = participants.map((person) => mapPixels(person, zoom));
      venues.forEach((venue) => {
        const position = { lat: venue.lat, lng: venue.lng };
        const isSelected = phase === "find" && selected?.id === venue.id;
        const point = mapPixels(position, zoom);
        const [x, y] = PIN_OFFSETS.find(([dx, dy]) => occupied.every((other) =>
          Math.hypot(point.x + dx - other.x, point.y + dy - other.y) >= 34,
        )) ?? PIN_OFFSETS[0];
        occupied.push({ x: point.x + x, y: point.y + y });
        const offset = x !== 0 || y !== 0;
        const scale = isSelected ? 16 : 13;
        if (offset) {
          addMarker({
            position,
            icon: { path: google.maps.SymbolPath.CIRCLE, scale: 3, fillColor: "#174654", fillOpacity: 1 },
            zIndex: 7,
          });
        }
        const pin = addMarker({
          position,
          title: `Option ${venue.rank}: ${venue.name}`,
          label: { text: String(venue.rank), color: "#fff", fontWeight: "700" },
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale,
            anchor: offset ? new google.maps.Point(-x / scale, -y / scale) : undefined,
            fillColor: isSelected ? "#4e56e0" : "#233751",
            fillOpacity: 1,
            strokeColor: "#fff",
            strokeWeight: 2,
          },
          zIndex: isSelected ? 15 : 10,
        });
        pin.addListener("click", () => onVenueSelect(venue.id));
      });
    }
    return () => overlays.forEach((overlay) => overlay.setMap(null));
  }, [map, onVenueSelect, participants, phase, selected?.id, venues, zoom]);

  useEffect(() => {
    if (!map || phase === "start") return;
    const people = new Map(participants.map((person) => [person.id, person]));
    const targets = phase === "find" || replayCount > 0 ? (selected ? [selected] : []) : venues;
    const comparing = phase === "find" && selected?.routes.some((route) => route.preview);
    const lines = targets.flatMap((venue) => venue.routes.flatMap((route) => {
      const person = people.get(route.participantId);
      if (!person) return [];
      const decoded = route.encodedPolyline ? decodePolyline(route.encodedPolyline) : [];
      const street = decoded.length > 1;
      const path = street ? decoded : schematicRoute(person, venue, route.mode);
      const color = route.preview ? MODE_COLORS[route.mode] : PERSON_COLORS[person.colorIndex % PERSON_COLORS.length];
      const opacity = comparing && !route.preview ? 0.32 : phase === "find" ? 0.9 : 0.6;
      const line = new google.maps.Polyline({
        map,
        strokeColor: color,
        strokeOpacity: street ? opacity : 0,
        strokeWeight: phase === "find" ? 5 : 3,
        icons: street ? undefined : [{
          icon: { path: "M 0,-1 0,1", strokeColor: color, strokeOpacity: opacity, strokeWeight: 2.5, scale: 3 },
          offset: "0",
          repeat: "12px",
        }],
        clickable: false,
      });
      return [{ line, path }];
    }));
    routeLines.current = lines;
    return () => {
      lines.forEach(({ line }) => line.setMap(null));
      routeLines.current = [];
    };
  }, [map, participants, phase, replayCount, selected, venues]);

  useEffect(() => {
    const fraction = phase === "explore" ? progress : phase === "find" ? selectionProgress : 1;
    routeLines.current.forEach(({ line, path }) => line.setPath(fraction < 1 ? visibleRoute(path, fraction) : path));
  }, [map, participants, phase, progress, replayCount, selected, selectionProgress, venues]);

  const caption = {
    start: "Every starting point",
    explore: "Tracing routes",
    connect: "Comparing meeting spots",
    find: "Meeting map",
  }[phase];
  const visibleRoutes = selected?.routes.filter((route) => participants.some((person) => person.id === route.participantId)) ?? [];
  const previewModes = [...new Set(visibleRoutes.filter((route) => route.preview).map((route) => route.mode))];
  const hasSchematic = visibleRoutes.some((route) => !route.encodedPolyline);
  const hasStreetTrace = visibleRoutes.some((route) => route.encodedPolyline);

  return (
    <section id="meetup-map" className="map-reveal" aria-label="Compare meeting spots">
      <div className="map-reveal__chrome">
        <div className="map-reveal__title"><h2>Meetup map</h2><p>{venues.length} meeting spots</p></div>
        {!mapUnavailable && <div className="map-reveal__controls">
          <button type="button" className="btn btn-ghost btn-sm" onClick={fitAll} disabled={!map}>Fit map</button>
          {phase !== "find" && <button type="button" className="btn btn-ghost btn-sm"
            onClick={() => { stopAnimation(); setPhase("find"); }}>Skip</button>}
          <button type="button" className="btn btn-secondary btn-sm" disabled={!map}
            onClick={() => setReplayCount((count) => count + 1)}>
            Replay routes
          </button>
        </div>}
      </div>
      {tip && <div className="map-reveal__tip">{tip}</div>}
      <p className="visually-hidden" aria-live="polite">{caption}</p>
      {mapUnavailable ? (
        <p className="map-reveal__map-status">The interactive map is unavailable. Compare travel times below.</p>
      ) : (
        <div className="map-reveal__frame">
          <div ref={containerRef} className="map-reveal__canvas" style={{ height }} aria-label="Animated meeting map" />
          <div className="map-reveal__stage" aria-hidden="true">
            <div className="map-reveal__stage-dots">
              {PHASES.map((step, index) => <i key={step} className={index <= PHASES.indexOf(phase) ? "is-complete" : undefined} />)}
            </div>
            {STEP_LABELS[phase]}
          </div>
        </div>
      )}
      {participants.length > 0 && !mapUnavailable && (
        <ul className="map-reveal__people" aria-label="Starting points">
          {participants.map((person) => <li key={person.id}>
            <span aria-hidden style={{ background: PERSON_COLORS[person.colorIndex % PERSON_COLORS.length] }}>{personPin(person)}</span>
            {person.name}
          </li>)}
        </ul>
      )}
      {(phase === "connect" || phase === "find" || mapUnavailable) && (
        <div className="map-reveal__compare" aria-label="Map options">
          {venues.map((venue) => (
            <button key={venue.id} type="button" aria-pressed={selected?.id === venue.id}
              onClick={() => showVenue(venue.id)}>
              <span className="map-reveal__rank">{venue.rank}</span>
              <span>{venue.name}</span>
            </button>
          ))}
        </div>
      )}
      {phase === "find" && !mapUnavailable && (
        <>
          {previewModes.length > 0 && <div className="map-reveal__legend" aria-label="Previewed modes">
            {previewModes.map((mode) => <span key={mode}><i style={{ background: MODE_COLORS[mode] }} />{travelModeLabel(mode)}</span>)}
          </div>}
          {(hasSchematic || hasStreetTrace) && <div className="map-reveal__note">
            {hasStreetTrace && <span><i aria-hidden /> Street route</span>}
            {hasSchematic && <span><i aria-hidden className="is-dashed" /> Approximate path</span>}
          </div>}
        </>
      )}
    </section>
  );
}
