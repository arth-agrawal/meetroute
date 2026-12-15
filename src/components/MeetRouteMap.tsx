"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps, INDIA_CENTER, getGoogleMapsApiKey } from "@/lib/googleMaps";

export type MapParticipant = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  letter: string;
};

export type MapVenue = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  rank: number;
};

type Props = {
  participants: MapParticipant[];
  venues: MapVenue[];
  selectedVenueId?: string;
  onVenueSelect?: (id: string) => void;
  height?: number | string;
  className?: string;
};

export function MeetRouteMap({
  participants,
  venues,
  selectedVenueId,
  onVenueSelect,
  height = 360,
  className = "",
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const overlaysRef = useRef<{
    markers: google.maps.Marker[];
    polylines: google.maps.Polyline[];
    circle?: google.maps.Circle;
  }>({ markers: [], polylines: [] });

  const apiKey = getGoogleMapsApiKey();

  useEffect(() => {
    if (!apiKey || !containerRef.current) return;

    let cancelled = false;

    loadGoogleMaps().then(() => {
      if (cancelled || !containerRef.current) return;

      if (!mapRef.current) {
        mapRef.current = new google.maps.Map(containerRef.current, {
          center: venues[0] ?? participants[0] ?? INDIA_CENTER,
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        });
      }

      const map = mapRef.current;
      overlaysRef.current.markers.forEach((m) => m.setMap(null));
      overlaysRef.current.polylines.forEach((p) => p.setMap(null));
      overlaysRef.current.circle?.setMap(null);
      overlaysRef.current = { markers: [], polylines: [] };

      const bounds = new google.maps.LatLngBounds();

      participants.forEach((p) => {
        const pos = { lat: p.lat, lng: p.lng };
        bounds.extend(pos);
        const marker = new google.maps.Marker({
          map,
          position: pos,
          label: { text: p.letter, color: "#fff", fontWeight: "700" },
          title: p.name,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 14,
            fillColor: "#1a73e8",
            fillOpacity: 1,
            strokeColor: "#fff",
            strokeWeight: 2,
          },
        });
        marker.addListener("click", () => {
          const title = document.createElement("strong");
          title.textContent = `${p.name}’s starting point`;
          const info = new google.maps.InfoWindow({ content: title });
          info.open({ map, anchor: marker });
        });
        overlaysRef.current.markers.push(marker);
      });

      venues.forEach((v) => {
        const pos = { lat: v.lat, lng: v.lng };
        bounds.extend(pos);
        const isSelected = v.id === selectedVenueId;
        const marker = new google.maps.Marker({
          map,
          position: pos,
          label: { text: String(v.rank), color: "#fff", fontWeight: "700" },
          title: v.name,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: isSelected ? 16 : 13,
            fillColor: isSelected ? "#e8710a" : "#34a853",
            fillOpacity: 1,
            strokeColor: "#fff",
            strokeWeight: 2,
          },
          zIndex: isSelected ? 10 : 5,
        });
        marker.addListener("click", () => onVenueSelect?.(v.id));
        overlaysRef.current.markers.push(marker);
      });

      const selectedVenue = venues.find((v) => v.id === selectedVenueId);
      if (selectedVenue) {
        participants.forEach((p) => {
          const line = new google.maps.Polyline({
            map,
            path: [
              { lat: p.lat, lng: p.lng },
              { lat: selectedVenue.lat, lng: selectedVenue.lng },
            ],
            strokeColor: "#e8710a",
            strokeOpacity: 0.65,
            strokeWeight: 3,
            geodesic: true,
          });
          overlaysRef.current.polylines.push(line);
        });
      }

      if (venues.length > 0) {
        const lats = venues.map((v) => v.lat);
        const lngs = venues.map((v) => v.lng);
        const cLat = lats.reduce((a, b) => a + b, 0) / lats.length;
        const cLng = lngs.reduce((a, b) => a + b, 0) / lngs.length;
        const circle = new google.maps.Circle({
          map,
          center: { lat: cLat, lng: cLng },
          radius: 1200,
          fillColor: "#e8710a",
          fillOpacity: 0.08,
          strokeColor: "#e8710a",
          strokeOpacity: 0.35,
          strokeWeight: 1,
          clickable: false,
        });
        overlaysRef.current.circle = circle;
      }

      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, 48);
      }
    }).catch(() => {
      if (!cancelled) setMapUnavailable(true);
    });

    return () => {
      cancelled = true;
    };
  }, [apiKey, participants, venues, selectedVenueId, onVenueSelect]);

  if (!apiKey || mapUnavailable) {
    return (
      <div className={`meet-map meet-map--fallback ${className}`} style={{ height }}>
        <p className="form-hint" style={{ padding: "1rem" }}>
          Interactive map unavailable. Use the Google Maps link on a restaurant card.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`meet-map ${className}`}
      style={{ height }}
      role="application"
      aria-label="Meeting map"
    />
  );
}
