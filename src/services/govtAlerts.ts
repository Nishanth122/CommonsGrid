import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { GovtDisasterAlert } from '../types';
import { haversineDistanceKm } from '../utils/geo';

const ENDPOINT = import.meta.env.VITE_GOVT_ALERTS_ENDPOINT || '/api/govt-alerts';

export interface GovtAlertFeedResponse {
  ok: boolean;
  fetchedAt: string;
  fromFallback: boolean;
  sources: {
    sachet: { ok: boolean; count: number; error?: string };
    gdacs: { ok: boolean; count: number; error?: string };
  };
  alerts: GovtDisasterAlert[];
}

export async function fetchLiveGovtAlerts(
  userLat: number,
  userLng: number,
  districtHint = ''
): Promise<GovtAlertFeedResponse> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(ENDPOINT, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Proxy returned HTTP ${res.status}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Govt alerts Cloud Function proxy not deployed on this host');
    }

    const data = await res.json();
    const alerts: GovtDisasterAlert[] = (data.alerts || []).map((alert: GovtDisasterAlert) => {
      const distanceKm =
        alert.lat !== null && alert.lng !== null
          ? Number(haversineDistanceKm(userLat, userLng, alert.lat, alert.lng).toFixed(1))
          : null;
      const districtMatch =
        Boolean(districtHint) &&
        `${alert.areaDesc} ${alert.title} ${alert.description}`
          .toLowerCase()
          .includes(districtHint.toLowerCase());
      const isNearUser =
        districtMatch || (distanceKm !== null && distanceKm <= Math.max(alert.radiusKm || 60, 75));

      return {
        ...alert,
        distanceKm,
        isNearUser,
      };
    });

    return {
      ok: true,
      fetchedAt: data.fetchedAt || new Date().toISOString(),
      fromFallback: false,
      sources: data.sources || {
        sachet: { ok: true, count: alerts.filter((a) => a.source === 'NDMA_SACHET').length },
        gdacs: { ok: true, count: alerts.filter((a) => a.source === 'GDACS').length },
      },
      alerts,
    };
  } catch (err) {
    // Graceful offline / non-proxy fallback: surface feed readiness status without throwing
    return {
      ok: false,
      fetchedAt: new Date().toISOString(),
      fromFallback: true,
      sources: {
        sachet: {
          ok: false,
          count: 0,
          error:
            err instanceof Error
              ? err.message
              : 'Deploy Firebase Cloud Function fetchGovtAlerts to enable live NDMA SACHET proxy',
        },
        gdacs: {
          ok: false,
          count: 0,
          error: 'GDACS proxy standby',
        },
      },
      alerts: [],
    };
  }
}

export async function dispatchSystemNotification(title: string, body: string): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === 'granted') {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 2147483000),
              title,
              body,
              schedule: { at: new Date(Date.now() + 250) },
            },
          ],
        });
      }
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/icons/icon-192.svg',
        tag: `commonsgrid-${Date.now()}`,
      });
    }
  } catch {
    // Non-fatal if OS/browser suppresses notifications
  }
}
