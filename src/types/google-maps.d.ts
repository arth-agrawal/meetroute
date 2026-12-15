/* Minimal Google Maps types for MeetRoute */
declare namespace google.maps {
  function importLibrary(name: "places" | "maps"): Promise<unknown>;

  class Map {
    constructor(el: HTMLElement, opts: MapOptions);
    fitBounds(bounds: LatLngBounds, padding?: number): void;
    addListener(event: string, handler: (e: MapMouseEvent) => void): MapsEventListener;
    getZoom(): number | undefined;
    setZoom(zoom: number): void;
    setCenter(center: LatLngLiteral): void;
  }
  interface MapsEventListener {
    remove(): void;
  }
  class Marker {
    constructor(opts?: MarkerOptions);
    setMap(map: Map | null): void;
    addListener(event: string, handler: () => void): void;
  }
  class Point {
    constructor(x: number, y: number);
  }
  class Polyline {
    constructor(opts?: PolylineOptions);
    setMap(map: Map | null): void;
    setPath(path: LatLngLiteral[]): void;
  }
  class Circle {
    constructor(opts?: CircleOptions);
    setMap(map: Map | null): void;
  }
  class LatLngBounds {
    extend(point: LatLngLiteral): void;
    isEmpty(): boolean;
  }
  class InfoWindow {
    constructor(opts?: { content?: string | HTMLElement });
    open(opts: { map: Map; anchor?: Marker }): void;
  }
  namespace places {
    class AutocompleteService {
      getPlacePredictions(
        request: AutocompletionRequest,
        callback: (
          predictions: AutocompletePrediction[] | null,
          status: PlacesServiceStatus,
        ) => void,
      ): void;
    }
    class PlacesService {
      constructor(attrContainer: HTMLDivElement);
      getDetails(
        request: PlaceDetailsRequest,
        callback: (place: PlaceResult | null, status: PlacesServiceStatus) => void,
      ): void;
    }
    interface AutocompletionRequest {
      input: string;
      componentRestrictions?: { country: string };
    }
    interface AutocompletePrediction {
      place_id: string;
      description: string;
      structured_formatting: {
        main_text: string;
        secondary_text: string;
      };
    }
    interface PlaceDetailsRequest {
      placeId: string;
      fields?: string[];
    }
    interface PlaceResult {
      geometry?: { location?: { lat(): number; lng(): number } };
      formatted_address?: string;
      name?: string;
      place_id?: string;
    }
    type PlacesServiceStatus = string;
  }
  interface MapOptions {
    center?: LatLngLiteral;
    zoom?: number;
    mapTypeControl?: boolean;
    streetViewControl?: boolean;
    fullscreenControl?: boolean;
    clickableIcons?: boolean;
    gestureHandling?: "cooperative" | "greedy" | "none" | "auto";
    styles?: { featureType?: string; elementType?: string; stylers: Record<string, string | number>[] }[];
  }
  interface MarkerOptions {
    map?: Map;
    position?: LatLngLiteral;
    title?: string;
    label?: { text: string; color?: string; fontWeight?: string; fontSize?: string };
    icon?: SymbolIcon;
    zIndex?: number;
  }
  interface PolylineOptions {
    map?: Map;
    path?: LatLngLiteral[];
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWeight?: number;
    geodesic?: boolean;
    clickable?: boolean;
    icons?: { icon: SymbolIcon; offset?: string; repeat?: string }[];
  }
  interface CircleOptions {
    map?: Map;
    center?: LatLngLiteral;
    radius?: number;
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWeight?: number;
    clickable?: boolean;
  }
  interface LatLngLiteral {
    lat: number;
    lng: number;
  }
  interface MapMouseEvent {
    latLng?: { lat(): number; lng(): number };
  }
  interface SymbolIcon {
    path?: SymbolPath | string;
    anchor?: Point;
    scale?: number;
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeWeight?: number;
    strokeOpacity?: number;
  }
  enum SymbolPath {
    CIRCLE,
  }
}

interface Window {
  google?: { maps: typeof google.maps };
  meetRouteMapsReady?: () => void;
}
