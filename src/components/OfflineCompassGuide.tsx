import React, { useEffect, useState } from 'react';
import { Compass, ExternalLink, LocateFixed, Navigation, Package } from 'lucide-react';
import type { VolunteerRoutePair } from '../types';
import {
  bearingToCardinal,
  buildGoogleMapsDirectionsUrl,
  calculateBearingDeg,
  formatDistance,
  haversineDistanceKm,
} from '../utils/geo';

interface OfflineCompassGuideProps {
  userLocation: { lat: number; lng: number; isLiveGps: boolean };
  routePair: VolunteerRoutePair | null;
  onRefreshGps: () => void;
}

export const OfflineCompassGuide: React.FC<OfflineCompassGuideProps> = ({
  userLocation,
  routePair,
  onRefreshGps,
}) => {
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null);
  const [leg, setLeg] = useState<'pickup' | 'deliver'>(
    routePair?.supplyPin ? 'pickup' : 'deliver'
  );

  useEffect(() => {
    setLeg(routePair?.supplyPin ? 'pickup' : 'deliver');
  }, [routePair?.needPin.id, routePair?.supplyPin?.id]);

  // Listen to live magnetometer / device orientation when available (mobile browsers & Android APK)
  useEffect(() => {
    const handler = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof webkitHeading === 'number' && !Number.isNaN(webkitHeading)) {
        setDeviceHeading(webkitHeading);
      } else if (typeof ev.alpha === 'number' && !Number.isNaN(ev.alpha)) {
        setDeviceHeading((360 - ev.alpha) % 360);
      }
    };
    window.addEventListener('deviceorientation', handler, true);
    return () => window.removeEventListener('deviceorientation', handler, true);
  }, []);

  if (!routePair) {
    return (
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 text-center text-zinc-400 text-xs">
        Select any &ldquo;I NEED&rdquo; pin from the dispatch feed to lock the offline GPS Compass
        &amp; Haversine Distance Guide.
      </div>
    );
  }

  const target =
    leg === 'pickup' && routePair.supplyPin ? routePair.supplyPin : routePair.needPin;

  const distKm = haversineDistanceKm(
    userLocation.lat,
    userLocation.lng,
    target.lat,
    target.lng
  );
  const targetBearing = calculateBearingDeg(
    userLocation.lat,
    userLocation.lng,
    target.lat,
    target.lng
  );
  const cardinal = bearingToCardinal(targetBearing);
  const relativeAngle =
    deviceHeading !== null ? (targetBearing - deviceHeading + 360) % 360 : targetBearing;

  return (
    <div className="bg-zinc-900 border border-amber-500/40 rounded-2xl p-4 space-y-4 text-zinc-100">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="font-bold text-sm text-amber-400">
              Offline GPS Compass &amp; Distance Guide
            </h3>
            <p className="text-[11px] text-zinc-400">
              Zero-internet Haversine vector &amp; live directional bearing
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefreshGps}
          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
        >
          <LocateFixed className="w-3.5 h-3.5 text-amber-400" />
          Sync GPS
        </button>
      </div>

      {/* Two-Leg Switcher if Paired with a Supply Pickup */}
      {routePair.supplyPin && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setLeg('pickup')}
            className={`px-3 py-2 rounded-xl text-xs font-bold border text-left cursor-pointer ${
              leg === 'pickup'
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400'
            }`}
          >
            <div className="flex items-center gap-1 text-[10px] uppercase">
              <Package className="w-3 h-3" /> Leg 1: Pickup Supply
            </div>
            <div className="truncate mt-0.5">{routePair.supplyPin.title}</div>
          </button>
          <button
            type="button"
            onClick={() => setLeg('deliver')}
            className={`px-3 py-2 rounded-xl text-xs font-bold border text-left cursor-pointer ${
              leg === 'deliver'
                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400'
            }`}
          >
            <div className="flex items-center gap-1 text-[10px] uppercase">
              <Navigation className="w-3 h-3" /> Leg 2: Deliver To
            </div>
            <div className="truncate mt-0.5">{routePair.needPin.title}</div>
          </button>
        </div>
      )}

      {/* Compass Dial + Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
        <div className="flex flex-col items-center justify-center py-2">
          <div className="relative w-36 h-36 rounded-full border-2 border-amber-500/50 bg-zinc-950 flex items-center justify-center">
            <span className="absolute top-1.5 text-[10px] font-bold text-amber-400">N</span>
            <span className="absolute bottom-1.5 text-[10px] font-bold text-zinc-500">S</span>
            <span className="absolute left-2 text-[10px] font-bold text-zinc-500">W</span>
            <span className="absolute right-2 text-[10px] font-bold text-zinc-500">E</span>

            {/* Directional Bearing Pointer */}
            <div
              className="w-24 h-24 flex items-center justify-center"
              style={{ transform: `rotate(${Math.round(relativeAngle)}deg)` }}
            >
              <svg viewBox="0 0 64 64" className="w-20 h-20">
                <polygon points="32,4 44,40 32,33 20,40" fill="#f59e0b" />
                <polygon points="32,60 24,40 32,45 40,40" fill="#3f3f46" />
                <circle cx="32" cy="32" r="4" fill="#fafafa" />
              </svg>
            </div>
          </div>
          <div className="text-[11px] text-zinc-400 mt-2">
            {deviceHeading !== null
              ? `Live Magnetometer (${Math.round(deviceHeading)}° heading)`
              : 'True-North Bearing Dial'}
          </div>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <div className="text-[10px] uppercase text-zinc-400 font-bold">Haversine Distance</div>
            <div className="text-2xl font-extrabold text-amber-400 mt-0.5">
              {formatDistance(distKm)}
            </div>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
            <div className="text-[10px] uppercase text-zinc-400 font-bold">
              Directional Bearing
            </div>
            <div className="text-lg font-extrabold text-white mt-0.5">
              {Math.round(targetBearing)}° {cardinal}
            </div>
          </div>

          <div className="text-[11px] text-zinc-400">
            Target GPS: <code className="text-zinc-200">{target.lat.toFixed(4)}, {target.lng.toFixed(4)}</code>
          </div>

          <a
            href={buildGoogleMapsDirectionsUrl({
              originLat: userLocation.lat,
              originLng: userLocation.lng,
              destLat: target.lat,
              destLng: target.lng,
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Turn-by-Turn in Google Maps</span>
          </a>
        </div>
      </div>
    </div>
  );
};
