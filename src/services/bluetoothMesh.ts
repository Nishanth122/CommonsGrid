import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { BleClient, textToDataView, dataViewToText, type ScanResult } from '@capacitor-community/bluetooth-le';
import type { BluetoothMeshMessage, CrisisCategory, CrisisUrgency } from '../types';
import {
  getAllMeshMessages,
  markMeshMessageSynced,
  saveMeshMessage,
} from './indexedDb';
import {
  checkActionCooldown,
  computeMeshIntegrityTag,
  FIELD_LIMITS,
  sanitizeText,
} from '../utils/security';

interface NativeBleMeshPlugin {
  requestMeshPermissions(): Promise<{ granted: boolean }>;
  getMeshStatus(): Promise<{
    supported: boolean;
    enabled: boolean;
    permissionsGranted: boolean;
    advertising: boolean;
    scanning: boolean;
  }>;
  startMeshNode(): Promise<{
    ok: boolean;
    gattServer: boolean;
    advertising: boolean;
    scanning: boolean;
  }>;
  stopMeshNode(): Promise<{ ok: boolean }>;
  setLatestPacket(options: { payload: string }): Promise<{ ok: boolean }>;
  sendPacketToPeer(options: {
    deviceId: string;
    payload: string;
  }): Promise<{ ok: boolean; incomingPayload?: string }>;
  addListener(
    eventName: 'peerDiscovered',
    listenerFunc: (data: { deviceId: string; name: string; rssi: number }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'packetReceived',
    listenerFunc: (data: { payload: string; deviceId: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'meshStatusChanged',
    listenerFunc: (data: {
      advertising: boolean;
      scanning?: boolean;
      gattServer?: boolean;
      errorCode?: number;
      scanErrorCode?: number;
    }) => void
  ): Promise<PluginListenerHandle>;
}

export interface MeshRadioStatus {
  gattServer: boolean;
  advertising: boolean;
  scanning: boolean;
  errorCode?: number;
}

const NativeBleMesh = registerPlugin<NativeBleMeshPlugin>('BleMesh');

// Custom CommonsGrid Mesh GATT Service & Characteristic UUIDs
export const COMMONSGRID_BLE_SERVICE_UUID = '0000c901-0000-1000-8000-00805f9b34fb';
export const COMMONSGRID_BLE_CHAR_UUID = '0000c902-0000-1000-8000-00805f9b34fb';

export interface DiscoveredMeshPeer {
  deviceId: string;
  name: string;
  rssi: number;
  lastSeen: string;
}

const VALID_KINDS = new Set<BluetoothMeshMessage['kind']>([
  'chat',
  'pin_have',
  'pin_need',
  'volunteer_claim',
]);

// Ephemeral pseudonymous device ID (no PII stored)
const LOCAL_DEVICE_ID = (() => {
  const key = 'commonsgrid_mesh_device_id';
  const existing = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  if (existing) return existing;
  const generated = `CG-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  if (typeof localStorage !== 'undefined') localStorage.setItem(key, generated);
  return generated;
})();

export function isBluetoothMeshSupported(): boolean {
  // Strictly restrict Bluetooth Mesh to standalone Capacitor native mobile app
  return Capacitor.isNativePlatform();
}

export function getLocalMeshDeviceId(): string {
  return LOCAL_DEVICE_ID;
}

class BluetoothMeshEngine {
  private initialized = false;
  private scanning = false;
  private advertising = false;
  private gattServerActive = false;
  private lastErrorCode: number | undefined;
  private nativeListenersAttached = false;
  private peers = new Map<string, DiscoveredMeshPeer>();
  private seenIds = new Set<string>();
  private lastRelayAttemptByPeer = new Map<string, number>();
  private peerListeners = new Set<(peers: DiscoveredMeshPeer[]) => void>();
  private messageListeners = new Set<(messages: BluetoothMeshMessage[]) => void>();
  private statusListeners = new Set<(status: MeshRadioStatus) => void>();

  private emitRadioStatus() {
    const snap: MeshRadioStatus = {
      gattServer: this.gattServerActive,
      advertising: this.advertising,
      scanning: this.scanning,
      errorCode: this.lastErrorCode,
    };
    this.statusListeners.forEach((cb) => cb(snap));
  }

  subscribeRadioStatus(cb: (status: MeshRadioStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb({
      gattServer: this.gattServerActive,
      advertising: this.advertising,
      scanning: this.scanning,
      errorCode: this.lastErrorCode,
    });
    return () => this.statusListeners.delete(cb);
  }

  private emitPeers() {
    const list = Array.from(this.peers.values());
    this.peerListeners.forEach((cb) => cb(list));
  }

  private async emitMessages() {
    const all = await getAllMeshMessages();
    all.forEach((m) => this.seenIds.add(m.msgId));
    this.messageListeners.forEach((cb) => cb(all));
  }

  isAdvertisingActive(): boolean {
    return this.advertising;
  }

  private async attachNativeListeners() {
    if (this.nativeListenersAttached || !isBluetoothMeshSupported()) return;
    this.nativeListenersAttached = true;
    try {
      await NativeBleMesh.addListener('peerDiscovered', (data) => {
        const peer: DiscoveredMeshPeer = {
          deviceId: data.deviceId,
          name: sanitizeText(data.name || 'CommonsGrid Peer', 40),
          rssi: data.rssi ?? -70,
          lastSeen: new Date().toISOString(),
        };
        this.peers.set(peer.deviceId, peer);
        this.emitPeers();

        // Auto-relay queued messages to newly spotted peers (throttled per peer every 15s)
        const now = Date.now();
        const lastAttempt = this.lastRelayAttemptByPeer.get(peer.deviceId) || 0;
        if (now - lastAttempt > 15000) {
          this.lastRelayAttemptByPeer.set(peer.deviceId, now);
          this.relayQueueToConnectedPeers().catch(() => {});
        }
      });

      await NativeBleMesh.addListener('packetReceived', (data) => {
        if (data.payload) {
          this.ingestIncomingPacket(data.payload).catch(() => {});
        }
      });

      await NativeBleMesh.addListener('meshStatusChanged', (data) => {
        this.advertising = Boolean(data.advertising);
        if (typeof data.scanning === 'boolean') this.scanning = data.scanning;
        if (typeof data.gattServer === 'boolean') this.gattServerActive = data.gattServer;
        this.lastErrorCode = data.errorCode ?? data.scanErrorCode;
        this.emitRadioStatus();
      });
    } catch {
      this.nativeListenersAttached = false;
    }
  }

  subscribePeers(cb: (peers: DiscoveredMeshPeer[]) => void): () => void {
    this.peerListeners.add(cb);
    cb(Array.from(this.peers.values()));
    return () => this.peerListeners.delete(cb);
  }

  subscribeMessages(cb: (messages: BluetoothMeshMessage[]) => void): () => void {
    this.messageListeners.add(cb);
    this.emitMessages();
    return () => this.messageListeners.delete(cb);
  }

  async initialize(): Promise<{ ok: boolean; error?: string }> {
    if (!isBluetoothMeshSupported()) {
      return { ok: false, error: 'Bluetooth Mesh is restricted to the standalone mobile app.' };
    }
    try {
      // Request Android 12+ Nearby Devices (SCAN + CONNECT + ADVERTISE) + Location permissions
      try {
        const perm = await NativeBleMesh.requestMeshPermissions();
        if (!perm.granted) {
          return {
            ok: false,
            error: 'Please allow Nearby Devices & Bluetooth permissions so phones can advertise and scan each other.',
          };
        }
      } catch {
        // Fallback to BleClient init if native plugin not registered
      }

      if (!this.initialized) {
        try {
          await BleClient.initialize({ androidNeverForLocation: false });
          const enabled = await BleClient.isEnabled();
          if (!enabled) {
            await BleClient.requestEnable();
          }
        } catch {
          // Continue to native mesh check
        }
        this.initialized = true;
      }

      await this.attachNativeListeners();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'BLE init failed' };
    }
  }

  async startScanning(): Promise<{ ok: boolean; advertising?: boolean; error?: string }> {
    const init = await this.initialize();
    if (!init.ok) return init;

    // Preferred: Native Android BLE Mesh Node (Simultaneous GATT Server + Advertiser + Scanner!)
    try {
      const nodeRes = await NativeBleMesh.startMeshNode();
      this.gattServerActive = Boolean(nodeRes.gattServer);
      this.scanning = Boolean(nodeRes.scanning);
      this.advertising = Boolean(nodeRes.advertising);
      this.lastErrorCode = undefined;
      this.emitRadioStatus();

      // Publish our newest local packet into our GATT server so scanning peers can read it too
      const all = await getAllMeshMessages();
      if (all.length > 0) {
        await NativeBleMesh.setLatestPacket({ payload: JSON.stringify(all[0]) }).catch(() => {});
      }
      return { ok: true, advertising: this.advertising };
    } catch (nativeErr) {
      // If Bluetooth is explicitly off or permissions missing, report clear message
      const msg = nativeErr instanceof Error ? nativeErr.message : '';
      if (msg.includes('Bluetooth is turned OFF') || msg.includes('permissions')) {
        return { ok: false, error: msg };
      }
    }

    // Fallback: Central-only BLE scan
    if (this.scanning) return { ok: true };
    try {
      this.scanning = true;
      await BleClient.requestLEScan(
        {
          services: [COMMONSGRID_BLE_SERVICE_UUID],
          allowDuplicates: true,
        },
        (result: ScanResult) => {
          const peer: DiscoveredMeshPeer = {
            deviceId: result.device.deviceId,
            name: sanitizeText(result.device.name || result.localName || 'CommonsGrid Peer', 40),
            rssi: result.rssi ?? -75,
            lastSeen: new Date().toISOString(),
          };
          this.peers.set(peer.deviceId, peer);
          this.emitPeers();
        }
      );

      setTimeout(() => {
        this.stopScanning();
      }, 20000);

      return { ok: true, advertising: false };
    } catch (err) {
      this.scanning = false;
      return { ok: false, error: err instanceof Error ? err.message : 'BLE scan failed' };
    }
  }

  async stopScanning(): Promise<void> {
    if (!isBluetoothMeshSupported()) return;
    try {
      await NativeBleMesh.stopMeshNode();
    } catch {
      // Ignore
    }
    if (this.scanning) {
      try {
        await BleClient.stopLEScan();
      } catch {
        // Ignore stop errors
      }
    }
    this.scanning = false;
    this.advertising = false;
  }

  async createAndQueueMessage(params: {
    kind: BluetoothMeshMessage['kind'];
    senderName: string;
    body: string;
    category?: CrisisCategory;
    urgency?: CrisisUrgency;
    lat?: number;
    lng?: number;
    targetPinId?: string;
    maxHops?: number;
  }): Promise<{ ok: true; message: BluetoothMeshMessage } | { ok: false; error: string }> {
    // Lightweight anti-flood cooldown (5s per device, zero network required)
    const cooldown = checkActionCooldown('mesh_message', 5000);
    if (!cooldown.allowed) {
      return {
        ok: false,
        error: `Please wait ${cooldown.waitSeconds}s before sending another mesh packet.`,
      };
    }

    const cleanBody = sanitizeText(params.body, FIELD_LIMITS.MESH_BODY);
    const cleanSender = sanitizeText(params.senderName || 'Anonymous Peer', FIELD_LIMITS.AUTHOR_NAME);
    if (!cleanBody) {
      return { ok: false, error: 'Message cannot be empty.' };
    }

    const msgId = `mesh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = new Date().toISOString();
    const boundedMaxHops = Math.min(Math.max(1, params.maxHops ?? FIELD_LIMITS.MESH_MAX_HOPS), FIELD_LIMITS.MESH_MAX_HOPS);

    const integrityTag = await computeMeshIntegrityTag({
      msgId,
      kind: params.kind,
      body: cleanBody,
      originDeviceId: LOCAL_DEVICE_ID,
      createdAt,
    });

    const msg: BluetoothMeshMessage = {
      msgId,
      kind: params.kind,
      senderName: cleanSender,
      body: cleanBody,
      category: params.category,
      urgency: params.urgency,
      lat: typeof params.lat === 'number' ? Number(params.lat.toFixed(5)) : undefined,
      lng: typeof params.lng === 'number' ? Number(params.lng.toFixed(5)) : undefined,
      targetPinId: params.targetPinId ? sanitizeText(params.targetPinId, 64) : undefined,
      hopCount: 0,
      maxHops: boundedMaxHops,
      createdAt,
      syncedToCloud: false,
      originDeviceId: LOCAL_DEVICE_ID,
      integrityTag,
    };

    // Enforce strict max packet byte size so oversized payloads never enter the mesh
    const serializedBytes = new TextEncoder().encode(JSON.stringify(msg)).length;
    if (serializedBytes > FIELD_LIMITS.MESH_MAX_BYTES) {
      return {
        ok: false,
        error: `Mesh packet exceeds ${FIELD_LIMITS.MESH_MAX_BYTES}-byte BLE limit.`,
      };
    }

    this.seenIds.add(msg.msgId);
    await saveMeshMessage(msg);
    await this.emitMessages();
    // Publish newest packet on our local GATT Server so incoming peer reads receive it
    if (isBluetoothMeshSupported()) {
      NativeBleMesh.setLatestPacket({ payload: JSON.stringify(msg) }).catch(() => {});
    }
    await this.relayQueueToConnectedPeers([msg]);
    return { ok: true, message: msg };
  }

  /**
   * Validates, sanitizes, and deduplicates an incoming BLE packet.
   * Drops oversized, malformed, replayed, tampered, or TTL-expired packets immediately.
   */
  private async ingestIncomingPacket(raw: string): Promise<boolean> {
    if (!raw || raw.length > FIELD_LIMITS.MESH_MAX_BYTES || !raw.startsWith('{')) {
      return false;
    }

    let parsed: Partial<BluetoothMeshMessage>;
    try {
      parsed = JSON.parse(raw) as Partial<BluetoothMeshMessage>;
    } catch {
      return false;
    }

    if (
      !parsed.msgId ||
      typeof parsed.msgId !== 'string' ||
      parsed.msgId.length > 64 ||
      this.seenIds.has(parsed.msgId) ||
      !parsed.kind ||
      !VALID_KINDS.has(parsed.kind) ||
      typeof parsed.hopCount !== 'number' ||
      typeof parsed.maxHops !== 'number' ||
      parsed.hopCount < 0 ||
      parsed.maxHops > FIELD_LIMITS.MESH_MAX_HOPS ||
      parsed.hopCount > parsed.maxHops ||
      !parsed.originDeviceId ||
      !parsed.createdAt
    ) {
      return false;
    }

    const cleanBody = sanitizeText(parsed.body, FIELD_LIMITS.MESH_BODY);
    const cleanSender = sanitizeText(parsed.senderName || 'Mesh Peer', FIELD_LIMITS.AUTHOR_NAME);
    if (!cleanBody) return false;

    // Verify lightweight integrity tag if present
    if (parsed.integrityTag) {
      const expected = await computeMeshIntegrityTag({
        msgId: parsed.msgId,
        kind: parsed.kind,
        body: cleanBody,
        originDeviceId: String(parsed.originDeviceId),
        createdAt: String(parsed.createdAt),
      });
      if (parsed.integrityTag !== expected) {
        return false; // Tampered or corrupted packet dropped
      }
    }

    const sanitizedMsg: BluetoothMeshMessage = {
      msgId: parsed.msgId,
      kind: parsed.kind,
      senderName: cleanSender,
      body: cleanBody,
      category: parsed.category,
      urgency: parsed.urgency,
      lat:
        typeof parsed.lat === 'number' && parsed.lat >= -90 && parsed.lat <= 90
          ? parsed.lat
          : undefined,
      lng:
        typeof parsed.lng === 'number' && parsed.lng >= -180 && parsed.lng <= 180
          ? parsed.lng
          : undefined,
      targetPinId: parsed.targetPinId ? sanitizeText(parsed.targetPinId, 64) : undefined,
      hopCount: parsed.hopCount,
      maxHops: parsed.maxHops,
      createdAt: String(parsed.createdAt),
      syncedToCloud: false,
      originDeviceId: sanitizeText(parsed.originDeviceId, 32),
      integrityTag: parsed.integrityTag,
    };

    this.seenIds.add(sanitizedMsg.msgId);
    const inserted = await saveMeshMessage(sanitizedMsg);
    if (inserted) {
      await this.emitMessages();
    }
    return inserted;
  }

  /**
   * Lightweight store-and-forward relay (zero heavy key-exchange handshakes):
   * Enforces max packet size, message ID deduplication, and hop TTL limit.
   */
  async relayQueueToConnectedPeers(messagesToRelay?: BluetoothMeshMessage[]): Promise<number> {
    if (!isBluetoothMeshSupported()) return 0;
    const queue = messagesToRelay ?? (await getAllMeshMessages());
    const relayable = queue.filter(
      (m) => m.hopCount < Math.min(m.maxHops, FIELD_LIMITS.MESH_MAX_HOPS)
    );
    let relayedPackets = 0;

    for (const peer of this.peers.values()) {
      // Preferred: Native Android GATT client with 512-byte MTU negotiation
      let usedNative = false;
      try {
        for (const msg of relayable.slice(0, 6)) {
          const forwarded: BluetoothMeshMessage = {
            ...msg,
            hopCount: msg.hopCount + 1,
          };
          const payload = JSON.stringify(forwarded);
          if (new TextEncoder().encode(payload).length > FIELD_LIMITS.MESH_MAX_BYTES) {
            continue;
          }
          const res = await NativeBleMesh.sendPacketToPeer({
            deviceId: peer.deviceId,
            payload,
          });
          usedNative = true;
          if (res.ok) {
            relayedPackets++;
          }
          if (res.incomingPayload) {
            await this.ingestIncomingPacket(res.incomingPayload);
          }
        }
        if (usedNative) continue;
      } catch {
        // Fall through to BleClient fallback if native send failed
      }

      try {
        await BleClient.connect(peer.deviceId);
        for (const msg of relayable.slice(0, 10)) {
          const forwarded: BluetoothMeshMessage = {
            ...msg,
            hopCount: msg.hopCount + 1,
          };
          const payload = JSON.stringify(forwarded);
          if (new TextEncoder().encode(payload).length > FIELD_LIMITS.MESH_MAX_BYTES) {
            continue;
          }
          await BleClient.write(
            peer.deviceId,
            COMMONSGRID_BLE_SERVICE_UUID,
            COMMONSGRID_BLE_CHAR_UUID,
            textToDataView(payload)
          );
          relayedPackets++;
        }

        try {
          const incomingView = await BleClient.read(
            peer.deviceId,
            COMMONSGRID_BLE_SERVICE_UUID,
            COMMONSGRID_BLE_CHAR_UUID
          );
          const raw = dataViewToText(incomingView);
          await this.ingestIncomingPacket(raw);
        } catch {
          // Peer characteristic may be write-only
        }

        await BleClient.disconnect(peer.deviceId);
      } catch {
        // Peer moved out of BLE range; packet remains in IndexedDB for next hop
      }
    }
    return relayedPackets;
  }

  async syncUnsyncedToCloud(
    uploadFn: (msg: BluetoothMeshMessage) => Promise<void>
  ): Promise<number> {
    const all = await getAllMeshMessages();
    const unsynced = all.filter((m) => !m.syncedToCloud);
    let syncedCount = 0;

    for (const msg of unsynced) {
      try {
        await uploadFn(msg);
        await markMeshMessageSynced(msg.msgId);
        syncedCount++;
      } catch {
        // Will retry next time connectivity stabilizes
      }
    }

    if (syncedCount > 0) {
      await this.emitMessages();
    }
    return syncedCount;
  }
}

export const bluetoothMeshEngine = new BluetoothMeshEngine();
