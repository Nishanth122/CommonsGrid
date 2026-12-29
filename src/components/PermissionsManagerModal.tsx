import React, { useState } from 'react';
import {
  Bell,
  Bluetooth,
  Camera,
  CheckCircle2,
  Database,
  Download,
  Globe,
  MapPin,
  ShieldAlert,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useCommonsGrid } from '../context/CommonsGridContext';
import {
  requestBluetoothPermission,
  requestCameraPermission,
  requestLocationPermission,
  requestNotificationsPermission,
  requestPersistentStoragePermission,
} from '../services/permissions';
import type { PermissionStateValue } from '../types';

function StatusBadge({ state }: { state: PermissionStateValue }) {
  const styles: Record<PermissionStateValue, string> = {
    granted: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    prompt: 'bg-amber-100 text-amber-800 border-amber-300',
    denied: 'bg-red-100 text-red-800 border-red-300',
    unsupported: 'bg-slate-100 text-slate-600 border-slate-300',
  };
  return (
    <span
      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${styles[state]}`}
    >
      {state}
    </span>
  );
}

export const PermissionsManagerModal: React.FC = () => {
  const {
    showPermissionsModal,
    setShowPermissionsModal,
    isNativeApp,
    permissions,
    refreshPermissions,
    locateUser,
    offlineMapMeta,
    isDownloadingMap,
    tileDownloadProgress,
    startDownloadOfflineMap,
    clearOfflineMap,
    showToast,
  } = useCommonsGrid();

  const [requesting, setRequesting] = useState<string | null>(null);

  if (!showPermissionsModal) return null;

  const handleRequest = async (key: string, fn: () => Promise<unknown>) => {
    setRequesting(key);
    try {
      await fn();
      await refreshPermissions();
    } finally {
      setRequesting(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-bold text-lg">Permissions &amp; Offline Readiness</h2>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                {isNativeApp ? (
                  <>
                    <Smartphone className="w-3 h-3" /> Mobile App (Capacitor)
                  </>
                ) : (
                  <>
                    <Globe className="w-3 h-3" /> Web PWA
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Only requests permissions relevant to your current platform.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPermissionsModal(false)}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-3">
          {/* 1. Location (GPS) */}
          <div className="border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">Location (GPS)</span>
                  <StatusBadge state={permissions.location} />
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Matches NDMA/GDACS alerts to your area, powers shortest-path routing &amp; offline
                  compass bearing.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={requesting === 'location'}
              onClick={() =>
                handleRequest('location', async () => {
                  await requestLocationPermission();
                  await locateUser();
                })
              }
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
            >
              {permissions.location === 'granted' ? 'Re-Sync' : 'Allow'}
            </button>
          </div>

          {/* 2. Camera */}
          <div className="border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">Camera</span>
                  <StatusBadge state={permissions.camera} />
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Captures Library of Things check-out &amp; check-in condition verification photos.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={requesting === 'camera'}
              onClick={() =>
                handleRequest('camera', async () => {
                  const res = await requestCameraPermission();
                  showToast(`Camera permission: ${res}`);
                })
              }
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
            >
              {permissions.camera === 'granted' ? 'Granted' : 'Allow'}
            </button>
          </div>

          {/* 3. Notifications */}
          <div className="border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">Notifications</span>
                  <StatusBadge state={permissions.notifications} />
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Delivers Library return reminders and urgent NDMA SACHET / GDACS disaster early
                  warnings.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={requesting === 'notifications'}
              onClick={() =>
                handleRequest('notifications', async () => {
                  const res = await requestNotificationsPermission();
                  showToast(`Notifications permission: ${res}`);
                })
              }
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
            >
              {permissions.notifications === 'granted' ? 'Granted' : 'Allow'}
            </button>
          </div>

          {/* 4. Persistent Storage */}
          <div className="border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">Persistent Offline Storage</span>
                    <StatusBadge state={permissions.persistentStorage} />
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Protects cached OpenStreetMap tiles &amp; IndexedDB emergency pins from eviction.
                    {permissions.storageQuotaMb
                      ? ` (${permissions.storageUsageMb ?? 0} MB / ${permissions.storageQuotaMb} MB)`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={requesting === 'storage'}
                onClick={() =>
                  handleRequest('storage', async () => {
                    const res = await requestPersistentStoragePermission();
                    showToast(`Persistent storage: ${res}`);
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {permissions.persistentStorage === 'granted' ? 'Locked' : 'Persist'}
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                {offlineMapMeta ? (
                  <span className="text-emerald-700 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Cached {offlineMapMeta.tileCount} tiles ({offlineMapMeta.estimatedMb} MB)
                  </span>
                ) : (
                  <span className="text-slate-600">No offline map tiles cached yet</span>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={startDownloadOfflineMap}
                  disabled={isDownloadingMap}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  {isDownloadingMap
                    ? `${tileDownloadProgress?.percent ?? 0}%`
                    : 'Download Tiles'}
                </button>
                {offlineMapMeta && (
                  <button
                    type="button"
                    onClick={clearOfflineMap}
                    className="px-2 py-1 rounded-md border border-slate-300 text-slate-700 text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 5. Mobile App Only: Bluetooth / Nearby Devices */}
          {isNativeApp ? (
            <div className="border-2 border-amber-300 bg-amber-50/50 rounded-xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <Bluetooth className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">Bluetooth / Nearby Devices</span>
                    <StatusBadge state={permissions.bluetooth || 'prompt'} />
                  </div>
                  <p className="text-xs text-slate-700 mt-0.5">
                    Mobile App Only (<code>BLUETOOTH_SCAN</code>, <code>BLUETOOTH_CONNECT</code>,{' '}
                    <code>BLUETOOTH_ADVERTISE</code>, <code>ACCESS_FINE_LOCATION</code>) for
                    offline BLE Mesh emergency relays.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={requesting === 'bluetooth'}
                onClick={() =>
                  handleRequest('bluetooth', async () => {
                    const res = await requestBluetoothPermission();
                    showToast(`Bluetooth Mesh permission: ${res}`);
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
              >
                Enable BLE
              </button>
            </div>
          ) : (
            <div className="border border-slate-200 bg-slate-50 rounded-xl p-3 text-xs text-slate-600 flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                <strong>Web Platform Detected:</strong> Bluetooth / Nearby Devices permissions are
                omitted on desktop &amp; mobile browsers and only requested inside the standalone
                CommonsGrid Android App (<code>.apk</code>).
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
