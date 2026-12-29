export const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
export const isGoogleMapsConfigured = Boolean(GOOGLE_MAPS_API_KEY.trim());

let loadPromise: Promise<typeof google> | null = null;

/**
 * Dynamically loads the Google Maps JavaScript API only when online and API key is configured.
 */
export function loadGoogleMapsApi(): Promise<typeof google> {
  if (!isGoogleMapsConfigured) {
    return Promise.reject(new Error('Google Maps API key is not configured'));
  }

  if (typeof window !== 'undefined' && (window as unknown as { google?: typeof google }).google?.maps) {
    return Promise.resolve((window as unknown as { google: typeof google }).google);
  }

  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-commonsgrid-gmaps="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve((window as unknown as { google: typeof google }).google));
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Maps JS API')));
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      GOOGLE_MAPS_API_KEY
    )}&libraries=geometry,places`;
    script.async = true;
    script.defer = true;
    script.dataset.commonsgridGmaps = '1';
    script.onload = () => {
      const g = (window as unknown as { google?: typeof google }).google;
      if (g?.maps) {
        resolve(g);
      } else {
        reject(new Error('Google Maps loaded without window.google.maps'));
      }
    };
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Failed to load Google Maps script'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}
