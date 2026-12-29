/* Minimal strict typings for dynamically loaded Google Maps JavaScript API & Directions API */
declare namespace google {
  namespace maps {
    interface LatLngLiteral {
      lat: number;
      lng: number;
    }

    enum SymbolPath {
      CIRCLE = 0,
    }

    enum TravelMode {
      DRIVING = 'DRIVING',
      WALKING = 'WALKING',
    }

    interface MapOptions {
      center: LatLngLiteral;
      zoom: number;
      mapTypeControl?: boolean;
      streetViewControl?: boolean;
      styles?: Array<Record<string, unknown>>;
    }

    class Map {
      constructor(el: HTMLElement, opts?: MapOptions);
    }

    interface MarkerOptions {
      position: LatLngLiteral;
      map: Map;
      title?: string;
      icon?: {
        path: SymbolPath;
        scale: number;
        fillColor: string;
        fillOpacity: number;
        strokeColor: string;
        strokeWeight: number;
      };
    }

    class Marker {
      constructor(opts?: MarkerOptions);
      addListener(event: string, cb: () => void): void;
    }

    interface CircleOptions {
      map: Map;
      center: LatLngLiteral;
      radius: number;
      fillColor: string;
      fillOpacity: number;
      strokeColor: string;
      strokeWeight: number;
    }

    class Circle {
      constructor(opts?: CircleOptions);
    }

    interface DirectionsRequest {
      origin: LatLngLiteral;
      destination: LatLngLiteral;
      waypoints?: Array<{ location: LatLngLiteral; stopover: boolean }>;
      travelMode: TravelMode;
    }

    interface DirectionsResult {
      routes: Array<{
        legs: Array<{
          distance?: { value: number; text: string };
          duration?: { value: number; text: string };
        }>;
      }>;
    }

    class DirectionsService {
      route(
        request: DirectionsRequest,
        callback: (result: DirectionsResult | null, status: string) => void
      ): void;
    }

    interface DirectionsRendererOptions {
      map: Map;
      suppressMarkers?: boolean;
      polylineOptions?: {
        strokeColor?: string;
        strokeWeight?: number;
      };
    }

    class DirectionsRenderer {
      constructor(opts?: DirectionsRendererOptions);
      setDirections(result: DirectionsResult): void;
    }
  }
}
