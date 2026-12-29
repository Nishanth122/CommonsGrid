import type { OfflineMapMeta } from '../types';
import { latLngToTile } from '../utils/geo';
import { clearOfflineMapMeta, getOfflineMapMeta, saveOfflineMapMeta } from './indexedDb';

export const OSM_TILE_CACHE_NAME = 'commonsgrid-osm-tiles-v1';

export interface TileDownloadProgress {
  completed: number;
  total: number;
  failed: number;
  percent: number;
}

/**
 * Downloads OpenStreetMap tiles around (centerLat, centerLng) for zoom levels 13..15
 * into Cache Storage so Leaflet renders the neighborhood map cleanly with zero internet.
 */
export async function downloadNeighborhoodTiles(
  centerLat: number,
  centerLng: number,
  onProgress?: (progress: TileDownloadProgress) => void
): Promise<OfflineMapMeta> {
  const urls: string[] = [];
  const zoomRadii: Array<{ z: number; r: number }> = [
    { z: 13, r: 2 },
    { z: 14, r: 3 },
    { z: 15, r: 3 },
  ];

  const subdomains = ['a', 'b', 'c'];
  let idx = 0;

  for (const { z, r } of zoomRadii) {
    const center = latLngToTile(centerLat, centerLng, z);
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        const sub = subdomains[idx++ % subdomains.length];
        urls.push(`https://${sub}.tile.openstreetmap.org/${z}/${center.x + dx}/${center.y + dy}.png`);
      }
    }
  }

  let completed = 0;
  let failed = 0;
  const total = urls.length;
  const cache = 'caches' in window ? await caches.open(OSM_TILE_CACHE_NAME) : null;

  // Throttle concurrency to respect OSM tile servers
  const concurrency = 6;
  let cursor = 0;

  async function worker() {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      try {
        if (cache) {
          const existing = await cache.match(url);
          if (!existing) {
            const response = await fetch(url, { mode: 'cors' });
            if (response.ok) {
              await cache.put(url, response.clone());
            } else {
              failed++;
            }
          }
        }
      } catch {
        failed++;
      } finally {
        completed++;
        onProgress?.({
          completed,
          total,
          failed,
          percent: Math.round((completed / total) * 100),
        });
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const cachedCount = Math.max(0, completed - failed);
  const meta: OfflineMapMeta = {
    cachedAt: new Date().toISOString(),
    centerLat,
    centerLng,
    tileCount: cachedCount,
    estimatedMb: Number(((cachedCount * 18) / 1024).toFixed(2)),
    zoomRange: 'z13–z15 (~5 km radius)',
  };

  await saveOfflineMapMeta(meta);
  return meta;
}

export async function getCachedMapSummary(): Promise<OfflineMapMeta | null> {
  return getOfflineMapMeta();
}

export async function clearCachedMapTiles(): Promise<void> {
  if ('caches' in window) {
    await caches.delete(OSM_TILE_CACHE_NAME);
  }
  await clearOfflineMapMeta();
}
