/** Browser Google Maps key — supports legacy and new env names. */
export function getGoogleMapsApiKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ??
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY
  );
}

export const INDIA_CENTER = { lat: 22.5, lng: 79 };

let loadPromise: Promise<void> | null = null;

export function loadGoogleMaps(): Promise<void> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return Promise.reject(new Error("Google Maps API key not configured"));
  if (typeof window === "undefined") return Promise.resolve();

  if (!loadPromise) {
    if (window.google?.maps?.Map) {
      return Promise.resolve();
    }

    loadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const params = new URLSearchParams({
        key: apiKey,
        loading: "async",
        callback: "meetRouteMapsReady",
      });
      script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
      script.async = true;

      window.meetRouteMapsReady = () => {
        delete window.meetRouteMapsReady;
        resolve();
      };
      script.onerror = () => {
        delete window.meetRouteMapsReady;
        script.remove();
        loadPromise = null;
        reject(new Error("Failed to load Google Maps"));
      };
      document.head.appendChild(script);
    });
  }
  return loadPromise;
}
