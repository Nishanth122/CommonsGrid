import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Camera } from '@capacitor/camera';
import { LocalNotifications } from '@capacitor/local-notifications';
import { BleClient } from '@capacitor-community/bluetooth-le';
import type { PermissionStateValue, PlatformPermissionsState } from '../types';

const NativeBleMesh = registerPlugin<{
  requestMeshPermissions(): Promise<{ granted: boolean }>;
}>('BleMesh');

export function isNativeMobileApp(): boolean {
  return Capacitor.isNativePlatform();
}

async function queryWebPermission(name: PermissionName): Promise<PermissionStateValue> {
  if (typeof navigator === 'undefined' || !navigator.permissions) return 'prompt';
  try {
    const status = await navigator.permissions.query({ name });
    if (status.state === 'granted') return 'granted';
    if (status.state === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function checkAllPlatformPermissions(): Promise<PlatformPermissionsState> {
  const native = isNativeMobileApp();

  let location: PermissionStateValue = 'prompt';
  let camera: PermissionStateValue = 'prompt';
  let notifications: PermissionStateValue = 'prompt';
  let persistentStorage: PermissionStateValue = 'prompt';
  let bluetooth: PermissionStateValue | undefined = native ? 'prompt' : undefined;
  let storageQuotaMb: number | undefined;
  let storageUsageMb: number | undefined;

  if (native) {
    try {
      const geo = await Geolocation.checkPermissions();
      location = geo.location === 'granted' ? 'granted' : geo.location === 'denied' ? 'denied' : 'prompt';
    } catch {
      location = 'prompt';
    }

    try {
      const cam = await Camera.checkPermissions();
      camera = cam.camera === 'granted' ? 'granted' : cam.camera === 'denied' ? 'denied' : 'prompt';
    } catch {
      camera = 'prompt';
    }

    try {
      const notif = await LocalNotifications.checkPermissions();
      notifications = notif.display === 'granted' ? 'granted' : notif.display === 'denied' ? 'denied' : 'prompt';
    } catch {
      notifications = 'prompt';
    }

    try {
      const enabled = await BleClient.isEnabled();
      bluetooth = enabled ? 'granted' : 'prompt';
    } catch {
      bluetooth = 'prompt';
    }
  } else {
    location = await queryWebPermission('geolocation');
    camera = await queryWebPermission('camera' as PermissionName);
    if (typeof window !== 'undefined' && 'Notification' in window) {
      notifications =
        Notification.permission === 'granted'
          ? 'granted'
          : Notification.permission === 'denied'
          ? 'denied'
          : 'prompt';
    } else {
      notifications = 'unsupported';
    }
  }

  // Persistent Storage works on both modern browsers and Android WebView
  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      const persisted = await navigator.storage.persisted();
      persistentStorage = persisted ? 'granted' : 'prompt';
      const estimate = await navigator.storage.estimate();
      if (estimate.quota) storageQuotaMb = Math.round(estimate.quota / (1024 * 1024));
      if (estimate.usage) storageUsageMb = Number((estimate.usage / (1024 * 1024)).toFixed(1));
    } catch {
      persistentStorage = 'unsupported';
    }
  } else {
    persistentStorage = 'unsupported';
  }

  return {
    location,
    camera,
    notifications,
    persistentStorage,
    ...(native ? { bluetooth } : {}),
    storageQuotaMb,
    storageUsageMb,
  };
}

export async function requestLocationPermission(): Promise<{
  status: PermissionStateValue;
  coords?: { lat: number; lng: number };
}> {
  if (isNativeMobileApp()) {
    try {
      const res = await Geolocation.requestPermissions();
      if (res.location === 'granted') {
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000 });
        return {
          status: 'granted',
          coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
        };
      }
      return { status: res.location === 'denied' ? 'denied' : 'prompt' };
    } catch {
      return { status: 'denied' };
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { status: 'unsupported' };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          status: 'granted',
          coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
        }),
      (err) => resolve({ status: err.code === err.PERMISSION_DENIED ? 'denied' : 'prompt' }),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });
}

export async function requestCameraPermission(): Promise<PermissionStateValue> {
  if (isNativeMobileApp()) {
    try {
      const res = await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
      return res.camera === 'granted' ? 'granted' : res.camera === 'denied' ? 'denied' : 'prompt';
    } catch {
      return 'denied';
    }
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported';
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((t) => t.stop());
    return 'granted';
  } catch {
    return 'denied';
  }
}

export async function requestNotificationsPermission(): Promise<PermissionStateValue> {
  if (isNativeMobileApp()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted' ? 'granted' : res.display === 'denied' ? 'denied' : 'prompt';
    } catch {
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }

  try {
    const perm = await Notification.requestPermission();
    return perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

export async function requestPersistentStoragePermission(): Promise<PermissionStateValue> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return 'unsupported';
  }
  try {
    const granted = await navigator.storage.persist();
    return granted ? 'granted' : 'prompt';
  } catch {
    return 'unsupported';
  }
}

export async function requestBluetoothPermission(): Promise<PermissionStateValue> {
  if (!isNativeMobileApp()) {
    return 'unsupported';
  }
  try {
    try {
      const perm = await NativeBleMesh.requestMeshPermissions();
      if (!perm.granted) return 'denied';
    } catch {
      // Fall back to BleClient
    }
    await BleClient.initialize({ androidNeverForLocation: false });
    const enabled = await BleClient.isEnabled();
    if (!enabled) {
      await BleClient.requestEnable();
    }
    return 'granted';
  } catch {
    return 'denied';
  }
}
