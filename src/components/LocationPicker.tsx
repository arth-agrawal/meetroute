"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { loadGoogleMaps, getGoogleMapsApiKey, INDIA_CENTER } from "@/lib/googleMaps";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { validCoordinates, type Coordinates } from "../../convex/lib/planningLimits";
import { getRecentLocations, saveRecentLocation } from "@/lib/recentLocations";

export type LocationValue = {
  lat: number;
  lng: number;
  label: string;
  displayName?: string;
  formattedAddress?: string;
  placeId?: string;
};

type Props = {
  value?: LocationValue;
  onChange: (loc: LocationValue | undefined) => void;
  placeholder?: string;
  label?: string;
  near?: Coordinates;
};

function PinIcon() {
  return (
    <svg className="loc-pin-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      <path
        fill="currentColor"
        d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"
      />
    </svg>
  );
}

export function LocationPicker({
  value,
  onChange,
  placeholder = "Search a landmark, address or neighborhood",
  label = "Starting location",
  near,
}: Props) {
  const inputId = useId();
  const mapRef = useRef<HTMLDivElement>(null);
  const searchPlaces = useAction(api.domain.locationSearch.search);
  const searchVersion = useRef(0);

  const [editing, setEditing] = useState(!value);
  const [mapMode, setMapMode] = useState(false);
  const [pendingPin, setPendingPin] = useState<Coordinates>();
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<LocationValue[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recents, setRecents] = useState<LocationValue[]>([]);

  const apiKey = getGoogleMapsApiKey();
  const centerLat = value?.lat ?? near?.lat ?? INDIA_CENTER.lat;
  const centerLng = value?.lng ?? near?.lng ?? INDIA_CENTER.lng;
  const localZoom = Boolean(value || near);

  const applyLocation = useCallback(
    (loc: LocationValue) => {
      if (!validCoordinates(loc)) {
        setError("Choose a valid starting point.");
        return;
      }
      const displayName = loc.displayName ?? loc.label;
      const formattedAddress = loc.formattedAddress ?? loc.label;
      const normalized: LocationValue = {
        ...loc,
        displayName,
        formattedAddress,
        label: formattedAddress ?? displayName,
      };
      if (normalized.placeId) {
        saveRecentLocation(normalized);
        setRecents(getRecentLocations());
      }
      onChange(normalized);
      setEditing(false);
      setError(null);
      setMapMode(false);
      setPendingPin(undefined);
      setLocating(false);
      setQuery("");
      searchVersion.current += 1;
      setSearching(false);
      setSearched(false);
      setSuggestions([]);
      setActiveIndex(-1);
    },
    [onChange],
  );

  useEffect(() => {
    setRecents(getRecentLocations());
  }, []);

  async function search() {
    const text = query.trim();
    if (text.length < 3 || searching) return;
    const pair = text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (pair) {
      const lat = Number(pair[1]);
      const lng = Number(pair[2]);
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        setError("Enter a valid latitude and longitude.");
        return;
      }
      applyLocation({ lat, lng, label: text, displayName: "Pinned coordinates" });
      return;
    }
    const request = ++searchVersion.current;
    setLocating(false);
    setSearching(true);
    setSearched(false);
    setSuggestions([]);
    setError(null);
    try {
      const locations = await searchPlaces({
        text,
        near: near ? { lat: near.lat, lng: near.lng } : undefined,
      });
      if (searchVersion.current !== request) return;
      setSuggestions(locations);
      setSearched(true);
    } catch (err) {
      if (searchVersion.current !== request) return;
      const message = err instanceof Error ? err.message : "";
      setError(message.includes("Another search")
        ? "Another search is running. Try again in a moment."
        : "Address search is unavailable. You can enter coordinates or choose a map pin.");
    } finally {
      if (searchVersion.current === request) setSearching(false);
    }
  }

  useEffect(() => {
    if (!apiKey || !mapMode || !mapRef.current) return;

    let cancelled = false;
    let marker: google.maps.Marker | undefined;
    let listener: google.maps.MapsEventListener | undefined;
    loadGoogleMaps().then(() => {
      if (cancelled || !mapRef.current) return;
      const center = { lat: centerLat, lng: centerLng };
      const map = new google.maps.Map(mapRef.current, {
        center,
        zoom: localZoom ? 13 : 5,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        clickableIcons: false,
      });

      listener = map.addListener("click", (e: google.maps.MapMouseEvent) => {
        const lat = e.latLng?.lat();
        const lng = e.latLng?.lng();
        if (lat == null || lng == null) return;
        if ((map.getZoom() ?? 0) < 10) {
          map.setCenter({ lat, lng });
          map.setZoom(10);
          return;
        }
        marker?.setMap(null);
        marker = new google.maps.Marker({ map, position: { lat, lng }, title: "Starting point preview" });
        setPendingPin({ lat, lng });
      });
    }).catch(() => {
      if (!cancelled) {
        setMapMode(false);
        setError("The map is unavailable. Use a landmark or enter coordinates.");
      }
    });

    return () => {
      cancelled = true;
      marker?.setMap(null);
      listener?.remove();
    };
  }, [apiKey, mapMode, centerLat, centerLng, localZoom]);

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError("This browser cannot get your location. Search or place a pin instead.");
      return;
    }
    const request = ++searchVersion.current;
    setLocating(true);
    setSearching(false);
    setSuggestions([]);
    setSearched(false);
    setActiveIndex(-1);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (searchVersion.current !== request) return;
        applyLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          displayName: "Current location",
          formattedAddress: "Your current GPS position",
          label: "Current location",
        });
      },
      () => {
        if (searchVersion.current !== request) return;
        setLocating(false);
        setError("Could not access your location. Search for a nearby place or use a map pin.");
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }

  function remove() {
    onChange(undefined);
    setEditing(true);
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0 && suggestions[activeIndex]) applyLocation(suggestions[activeIndex]);
      else void search();
    } else if (e.key === "ArrowDown" && suggestions.length) {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp" && suggestions.length) {
      e.preventDefault();
      setActiveIndex((i) => i <= 0 ? suggestions.length - 1 : i - 1);
    } else if (e.key === "Escape") {
      setSuggestions([]);
      setActiveIndex(-1);
    }
  }

  if (value && !editing) {
    return (
      <div className="loc-selected-card">
        <div className="loc-selected-card__icon">
          <PinIcon />
        </div>
        <div className="loc-selected-card__body">
          <div className="loc-selected-card__name">
            {value.displayName ?? value.label}
          </div>
          {(value.formattedAddress ?? value.label) && (
            <div className="loc-selected-card__address">
              {value.formattedAddress ?? value.label}
            </div>
          )}
        </div>
        <div className="loc-selected-card__actions">
          <button type="button" className="btn-text" onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" className="btn-text btn-text--danger" onClick={remove}>
            Remove
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="location-picker">
      <label className="loc-field-label" htmlFor={inputId}>{label}</label>
      <div className="loc-search-wrap">
        <PinIcon />
        <input
          id={inputId}
          className="loc-search-input"
          value={query}
          onChange={(e) => {
            searchVersion.current += 1;
            setQuery(e.target.value);
            setActiveIndex(-1);
            setSuggestions([]);
            setSearching(false);
            setSearched(false);
            setLocating(false);
            setError(null);
          }}
          onKeyDown={onInputKeyDown}
          placeholder={placeholder}
          maxLength={120}
          autoComplete="off"
        />
        <button type="button" className="loc-search-submit" disabled={searching || query.trim().length < 3}
          aria-label={`Search ${label.toLowerCase()}`} onClick={() => void search()}>
          {searching ? "Searching…" : "Search"}
        </button>
      </div>

      {suggestions.length > 0 && (
        <ul className="loc-suggestions" role="listbox">
          {suggestions.map((s, i) => (
            <li key={s.placeId} role="option" aria-selected={i === activeIndex}>
              <button
                type="button"
                className={`loc-suggestion-item ${i === activeIndex ? "loc-suggestion-item--active" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyLocation(s)}
              >
                <PinIcon />
                <span className="loc-suggestion-item__text">
                  <strong>{s.displayName}</strong>
                  <span>{s.formattedAddress}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {searched && suggestions.length === 0 && (
        <p className="form-hint" role="status">No matches. Try adding the neighborhood and city.</p>
      )}

      <div className="loc-actions">
        <button type="button" className="loc-action-btn" onClick={useCurrentLocation} disabled={locating}>
          <span aria-hidden>◎</span> {locating ? "Getting location…" : "Current location"}
        </button>
        {apiKey && (
          <button
            type="button"
            className={`loc-action-btn ${mapMode ? "loc-action-btn--active" : ""}`}
            aria-expanded={mapMode}
            onClick={() => {
              searchVersion.current += 1;
              setSearching(false);
              setLocating(false);
              setError(null);
              setPendingPin(undefined);
              setMapMode(!mapMode);
            }}
          >
            {mapMode ? "Hide map" : "Choose on map"}
          </button>
        )}
      </div>

      {recents.length > 0 && editing && (
        <details className="loc-recents">
          <summary className="loc-recents-label">Recent places</summary>
          {recents.map((r) => (
            <button
              key={`${r.placeId ?? r.label}-${r.lat}`}
              type="button"
              className="loc-recent-item"
              onClick={() => applyLocation(r)}
            >
              <strong>{r.displayName ?? r.label}</strong>
              <span>{r.formattedAddress ?? r.label}</span>
            </button>
          ))}
        </details>
      )}

      {mapMode && apiKey && (
        <div className="loc-map-picker">
          <div ref={mapRef} className="loc-map-canvas" aria-label="Choose a starting point from the map" />
          <div className="loc-map-picker__footer">
            <p className="form-hint">{pendingPin ? "Pin placed. Confirm or tap to move it." : "Zoom into the area, then tap to place a pin."}</p>
            <button type="button" className="btn btn-primary btn-sm" disabled={!pendingPin}
              onClick={() => pendingPin && applyLocation({
                ...pendingPin,
                displayName: "Pinned location",
                label: `${pendingPin.lat.toFixed(4)}, ${pendingPin.lng.toFixed(4)}`,
              })}>
              Use this pin
            </button>
          </div>
        </div>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
