import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Compass, ExternalLink, Layers, Navigation, WifiOff, X } from 'lucide-react';
import type { CrisisPin, DisasterZone, NetworkQuality, VolunteerRoutePair } from '../types';
import { isGoogleMapsConfigured, loadGoogleMapsApi } from '../services/googleMaps';
import { buildGoogleMapsDirectionsUrl, formatDistance } from '../utils/geo';
import { escapeHtml } from '../utils/security';

interface DualModeMapProps {
  center: { lat: number; lng: number };
  pins: CrisisPin[];
  disasterZone: DisasterZone | null;
  activeRoute: VolunteerRoutePair | null;
  networkQuality: NetworkQuality;
  darkTheme?: boolean;
  heightClass?: string;
  onSelectPin?: (pin: CrisisPin) => void;
  onClearRoute?: () => void;
  onPickLocation?: (lat: number, lng: number) => void;
  pickedPoint?: { lat: number; lng: number; radiusKm?: number } | null;
}

export const DualModeMap: React.FC<DualModeMapProps> = ({
  center,
  pins,
  disasterZone,
  activeRoute,
  networkQuality,
  darkTheme = true,
  heightClass = 'h-[420px] lg:h-[560px]',
  onSelectPin,
  onClearRoute,
  onPickLocation,
  pickedPoint,
}) => {
  const shouldUseGoogleMaps =
    networkQuality === 'online' && isGoogleMapsConfigured && !onPickLocation;

  const [engine, setEngine] = useState<'google' | 'leaflet'>(
    shouldUseGoogleMaps ? 'google' : 'leaflet'
  );
  const [routeSummary, setRouteSummary] = useState<string | null>(null);

  const googleContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletLayerGroupRef = useRef<L.LayerGroup | null>(null);

  // Switch engine dynamically based on live network quality
  useEffect(() => {
    setEngine(shouldUseGoogleMaps ? 'google' : 'leaflet');
  }, [shouldUseGoogleMaps]);

  // 1. GOOGLE MAPS JS API + DIRECTIONS API (Online Mode)
  useEffect(() => {
    if (engine !== 'google' || !googleContainerRef.current) return;
    let cancelled = false;

    loadGoogleMapsApi()
      .then((g) => {
        if (cancelled || !googleContainerRef.current) return;

        const map = new g.maps.Map(googleContainerRef.current, {
          center: { lat: center.lat, lng: center.lng },
          zoom: 13,
          mapTypeControl: false,
          streetViewControl: false,
          styles: darkTheme
            ? [
                { elementType: 'geometry', stylers: [{ color: '#18181b' }] },
                { elementType: 'labels.text.stroke', stylers: [{ color: '#18181b' }] },
                { elementType: 'labels.text.fill', stylers: [{ color: '#a1a1aa' }] },
                { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#27272a' }] },
                { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#09090b' }] },
              ]
            : undefined,
        });

        // User GPS Marker
        new g.maps.Marker({
          position: { lat: center.lat, lng: center.lng },
          map,
          title: 'Your GPS Location',
          icon: {
            path: g.maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#38bdf8',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        });

        // Active Admin Disaster Zone Circle
        if (disasterZone?.active) {
          new g.maps.Circle({
            map,
            center: { lat: disasterZone.lat, lng: disasterZone.lng },
            radius: disasterZone.radiusKm * 1000,
            fillColor: '#ef4444',
            fillOpacity: 0.22,
            strokeColor: '#ef4444',
            strokeWeight: 2,
          });
        }

        // Crisis Pins
        pins.forEach((pin) => {
          const fillColor =
            pin.type === 'have'
              ? '#10b981'
              : pin.urgency === 'critical'
              ? '#ef4444'
              : pin.urgency === 'high'
              ? '#f59e0b'
              : '#38bdf8';

          const marker = new g.maps.Marker({
            position: { lat: pin.lat, lng: pin.lng },
            map,
            title: `${pin.type.toUpperCase()}: ${pin.title}`,
            icon: {
              path: g.maps.SymbolPath.CIRCLE,
              scale: pin.urgency === 'critical' ? 10 : 8,
              fillColor,
              fillOpacity: 0.95,
              strokeColor: '#09090b',
              strokeWeight: 2,
            },
          });

          marker.addListener('click', () => onSelectPin?.(pin));
        });

        // Real-time shortest-path routing via Google Maps Directions API
        if (activeRoute) {
          const directionsService = new g.maps.DirectionsService();
          const directionsRenderer = new g.maps.DirectionsRenderer({
            map,
            suppressMarkers: true,
            polylineOptions: {
              strokeColor: '#f59e0b',
              strokeWeight: 5,
            },
          });

          const waypoints = activeRoute.supplyPin
            ? [
                {
                  location: {
                    lat: activeRoute.supplyPin.lat,
                    lng: activeRoute.supplyPin.lng,
                  },
                  stopover: true,
                },
              ]
            : [];

          directionsService.route(
            {
              origin: { lat: center.lat, lng: center.lng },
              destination: {
                lat: activeRoute.needPin.lat,
                lng: activeRoute.needPin.lng,
              },
              waypoints,
              travelMode: g.maps.TravelMode.DRIVING,
            },
            (result, status) => {
              if (!cancelled && status === 'OK' && result) {
                directionsRenderer.setDirections(result);
                const legs = result.routes[0]?.legs || [];
                const totalMeters = legs.reduce((sum, l) => sum + (l.distance?.value || 0), 0);
                const totalSecs = legs.reduce((sum, l) => sum + (l.duration?.value || 0), 0);
                setRouteSummary(
                  `Google Directions: ${(totalMeters / 1000).toFixed(2)} km · ~${Math.max(
                    1,
                    Math.round(totalSecs / 60)
                  )} min`
                );
              } else if (!cancelled) {
                setRouteSummary(
                  `Direct Bearing: ${formatDistance(activeRoute.distanceKm)} (${Math.round(
                    activeRoute.bearingDeg
                  )}° ${activeRoute.cardinal})`
                );
              }
            }
          );
        } else {
          setRouteSummary(null);
        }
      })
      .catch(() => {
        if (!cancelled) setEngine('leaflet');
      });

    return () => {
      cancelled = true;
    };
  }, [engine, center.lat, center.lng, pins, disasterZone, activeRoute, darkTheme, onSelectPin]);

  // 2. LEAFLET + CACHED OPENSTREETMAP TILES (Offline / Patchy / Fallback Mode)
  useEffect(() => {
    if (engine !== 'leaflet' || !leafletContainerRef.current) return;

    if (!leafletMapRef.current) {
      const map = L.map(leafletContainerRef.current, {
        center: [center.lat, center.lng],
        zoom: 13,
        zoomControl: true,
        attributionControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        crossOrigin: true,
      }).addTo(map);

      leafletLayerGroupRef.current = L.layerGroup().addTo(map);
      leafletMapRef.current = map;
    }

    const map = leafletMapRef.current;
    const layerGroup = leafletLayerGroupRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();

    // Handle click-to-pick in Admin Map Picker
    map.off('click');
    if (onPickLocation) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickLocation(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
      });
    }

    // User GPS position marker
    L.circleMarker([center.lat, center.lng], {
      radius: 8,
      color: '#ffffff',
      weight: 2,
      fillColor: '#38bdf8',
      fillOpacity: 1,
    })
      .bindPopup('<strong>Your GPS Location</strong>')
      .addTo(layerGroup);

    // Admin Active Disaster Zone Circle (Red Alert Zone)
    if (disasterZone?.active) {
      L.circle([disasterZone.lat, disasterZone.lng], {
        radius: disasterZone.radiusKm * 1000,
        color: '#ef4444',
        weight: 2.5,
        fillColor: '#ef4444',
        fillOpacity: 0.22,
        dashArray: '6 4',
      })
        .bindPopup(
          `<strong>🚨 ${escapeHtml(disasterZone.type)} Alert Zone</strong><br/>${escapeHtml(
            disasterZone.title
          )}<br/>Radius: ${Number(disasterZone.radiusKm)} km`
        )
        .addTo(layerGroup);
    }

    // Admin Draft Picker Preview Circle
    if (pickedPoint) {
      L.circle([pickedPoint.lat, pickedPoint.lng], {
        radius: (pickedPoint.radiusKm || 3) * 1000,
        color: '#f59e0b',
        weight: 2,
        fillColor: '#f59e0b',
        fillOpacity: 0.18,
      }).addTo(layerGroup);
      L.circleMarker([pickedPoint.lat, pickedPoint.lng], {
        radius: 7,
        color: '#09090b',
        weight: 2,
        fillColor: '#f59e0b',
        fillOpacity: 1,
      }).addTo(layerGroup);
    }

    // Crisis Pins ("I HAVE" & "I NEED")
    pins.forEach((pin) => {
      const color =
        pin.type === 'have'
          ? '#10b981'
          : pin.urgency === 'critical'
          ? '#ef4444'
          : pin.urgency === 'high'
          ? '#f59e0b'
          : '#38bdf8';

      const marker = L.circleMarker([pin.lat, pin.lng], {
        radius: pin.urgency === 'critical' && pin.type === 'need' ? 10 : 8,
        color: '#09090b',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      });

      const badge =
        pin.type === 'have'
          ? `I HAVE (${escapeHtml(pin.category)})`
          : `I NEED · ${escapeHtml(pin.urgency.toUpperCase())} (${escapeHtml(pin.category)})`;

      marker.bindPopup(
        `<div style="font-size:12px"><strong>${badge}</strong><br/>${escapeHtml(
          pin.title
        )}${
          pin.address
            ? `<br/><span style="opacity:0.85">📍 ${escapeHtml(pin.address)}</span>`
            : ''
        }<br/><span style="opacity:0.75">${escapeHtml(pin.authorName)}</span></div>`
      );
      marker.on('click', () => onSelectPin?.(pin));
      marker.addTo(layerGroup);
    });

    // Shortest-path route polyline (Offline/Leaflet vector route)
    if (activeRoute) {
      const points: L.LatLngExpression[] = [[center.lat, center.lng]];
      if (activeRoute.supplyPin) {
        points.push([activeRoute.supplyPin.lat, activeRoute.supplyPin.lng]);
      }
      points.push([activeRoute.needPin.lat, activeRoute.needPin.lng]);

      L.polyline(points, {
        color: '#f59e0b',
        weight: 4,
        dashArray: networkQuality === 'offline' ? '8 6' : undefined,
      }).addTo(layerGroup);

      setRouteSummary(
        `${networkQuality === 'offline' ? 'Offline GPS Vector' : 'Shortest Path'}: ${formatDistance(
          activeRoute.distanceKm
        )} · Bearing ${Math.round(activeRoute.bearingDeg)}° ${activeRoute.cardinal}`
      );
    } else {
      setRouteSummary(null);
    }

    setTimeout(() => {
      map.invalidateSize();
    }, 100);
  }, [
    engine,
    center.lat,
    center.lng,
    pins,
    disasterZone,
    activeRoute,
    networkQuality,
    onSelectPin,
    onPickLocation,
    pickedPoint,
  ]);

  // Clean up Leaflet on unmount or when switching to Google Maps
  useEffect(() => {
    if (engine === 'google' && leafletMapRef.current) {
      leafletMapRef.current.remove();
      leafletMapRef.current = null;
      leafletLayerGroupRef.current = null;
    }
    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
        leafletLayerGroupRef.current = null;
      }
    };
  }, [engine]);

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border ${
        darkTheme ? 'border-zinc-800 bg-zinc-950 crisis-leaflet' : 'border-slate-200 bg-slate-100'
      }`}
    >
      {/* Top Floating Engine + Legend Strip */}
      <div className="absolute top-3 left-3 right-3 z-[400] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div
          className={`pointer-events-auto px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 ${
            engine === 'google'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-300'
              : networkQuality === 'offline'
              ? 'bg-red-950/90 border-red-500/50 text-red-200'
              : 'bg-zinc-900/90 border-amber-500/40 text-amber-300'
          }`}
        >
          {networkQuality === 'offline' ? (
            <WifiOff className="w-3.5 h-3.5" />
          ) : (
            <Layers className="w-3.5 h-3.5" />
          )}
          <span>
            {engine === 'google'
              ? 'Google Maps + Directions API (Live)'
              : networkQuality === 'offline'
              ? 'Cached Offline OSM Map + GPS Compass'
              : 'Leaflet OSM Map (Offline-Cached Ready)'}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-950/85 border border-zinc-700 text-[10px] font-semibold text-zinc-200">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" /> Critical Need
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> High Need
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> I Have / Supply
          </span>
        </div>
      </div>

      {/* Map Viewport */}
      {engine === 'google' ? (
        <div ref={googleContainerRef} className={`w-full ${heightClass}`} />
      ) : (
        <div ref={leafletContainerRef} className={`w-full ${heightClass}`} />
      )}

      {/* Bottom Floating Active Route Summary + Google Maps Link + Reset Path */}
      {routeSummary && activeRoute && (
        <div className="absolute bottom-3 left-3 right-3 z-[400] bg-zinc-950/95 border border-amber-500/50 rounded-xl px-3 py-2.5 text-xs text-zinc-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {networkQuality === 'offline' ? (
              <Compass className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Navigation className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-semibold truncate">{routeSummary}</div>
              <div className="text-[11px] text-amber-300 font-bold truncate">
                → {activeRoute.needPin.title}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={buildGoogleMapsDirectionsUrl({
                originLat: center.lat,
                originLng: center.lng,
                destLat: activeRoute.needPin.lat,
                destLng: activeRoute.needPin.lng,
                waypointLat: activeRoute.supplyPin?.lat,
                waypointLng: activeRoute.supplyPin?.lng,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-[11px] flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Google Maps</span>
            </a>
            {onClearRoute && (
              <button
                type="button"
                onClick={onClearRoute}
                title="Reset / Clear Map Path"
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
