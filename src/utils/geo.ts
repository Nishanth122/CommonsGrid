import type { CrisisPin, CrisisUrgency, VolunteerRoutePair } from '../types';

const EARTH_RADIUS_KM = 6371;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Haversine great-circle distance in kilometers.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Initial forward azimuth / compass bearing in degrees [0, 360).
 */
export function calculateBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);

  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360) % 360;
}

export function bearingToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx];
}

export function formatDistance(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(2)} km`;
}

const URGENCY_WEIGHT: Record<CrisisUrgency, number> = {
  critical: 100,
  high: 50,
  standard: 20,
};

/**
 * Pairs each open "I NEED" pin with either the closest matching-category "I HAVE" supply pin
 * (for pickup -> delivery routing) or the volunteer's current GPS position.
 * Sorted by urgency weight first, then shortest distance.
 */
export function computeOptimalDispatchPairs(
  pins: CrisisPin[],
  volunteerLat: number,
  volunteerLng: number
): VolunteerRoutePair[] {
  const openNeeds = pins.filter((p) => p.type === 'need' && p.status !== 'fulfilled');
  const openHaves = pins.filter((p) => p.type === 'have' && p.status !== 'fulfilled');

  const pairs: VolunteerRoutePair[] = openNeeds.map((needPin) => {
    const matchingSupplies = openHaves.filter((h) => h.category === needPin.category);
    let bestSupply: CrisisPin | undefined;
    let bestSupplyDist = Infinity;

    for (const supply of matchingSupplies) {
      const dist = haversineDistanceKm(supply.lat, supply.lng, needPin.lat, needPin.lng);
      if (dist < bestSupplyDist) {
        bestSupplyDist = dist;
        bestSupply = supply;
      }
    }

    const volToNeed = haversineDistanceKm(volunteerLat, volunteerLng, needPin.lat, needPin.lng);
    const originLat = bestSupply ? bestSupply.lat : volunteerLat;
    const originLng = bestSupply ? bestSupply.lng : volunteerLng;
    const distanceKm = bestSupply
      ? haversineDistanceKm(volunteerLat, volunteerLng, bestSupply.lat, bestSupply.lng) + bestSupplyDist
      : volToNeed;

    const bearingDeg = calculateBearingDeg(volunteerLat, volunteerLng, needPin.lat, needPin.lng);
    // Deprioritize pushed/rescheduled pins so immediate un-pushed needs rank above them
    const rescheduledPenalty = needPin.scheduledForTime ? 35 : 0;
    const priorityScore = URGENCY_WEIGHT[needPin.urgency] - distanceKm * 3.5 - rescheduledPenalty;

    return {
      needPin,
      supplyPin: bestSupply,
      originLat,
      originLng,
      originLabel: bestSupply ? `Supply: ${bestSupply.title}` : 'Your GPS Location',
      distanceKm,
      bearingDeg,
      cardinal: bearingToCardinal(bearingDeg),
      priorityScore,
    };
  });

  return pairs.sort((a, b) => b.priorityScore - a.priorityScore);
}

/**
 * Builds an official Google Maps turn-by-turn directions URL (opens native Google Maps app on Android/iOS).
 */
export function buildGoogleMapsDirectionsUrl(params: {
  originLat?: number;
  originLng?: number;
  destLat: number;
  destLng: number;
  waypointLat?: number;
  waypointLng?: number;
}): string {
  const qs = new URLSearchParams({
    api: '1',
    destination: `${params.destLat},${params.destLng}`,
    travelmode: 'driving',
  });
  if (typeof params.originLat === 'number' && typeof params.originLng === 'number') {
    qs.set('origin', `${params.originLat},${params.originLng}`);
  }
  if (typeof params.waypointLat === 'number' && typeof params.waypointLng === 'number') {
    qs.set('waypoints', `${params.waypointLat},${params.waypointLng}`);
  }
  return `https://www.google.com/maps/dir/?${qs.toString()}`;
}

/**
 * Builds a Google Maps search URL for a street address or GPS coordinate.
 */
export function buildGoogleMapsPlaceUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Slippy map tile coordinates for OSM tile caching.
 */
export function latLngToTile(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const latRad = toRad(lat);
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}
