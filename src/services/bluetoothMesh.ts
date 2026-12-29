import { Capacitor } from '@capacitor/core';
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
  private peers = new Map<string, DiscoveredMeshPeer>();
  private seenIds = new Set<string>();
  private peerListeners = new Set<(peers: DiscoveredMeshPeer[]) => void>();
  private messageListeners = new Set<(messages: BluetoothMeshMessage[]) => void>();

  private emitPeers() {
    const list = Array.from(this.peers.values());
    this.peerListeners.forEach((cb) => cb(list));
  }

  private async emitMessages() {
    const all = await getAllMeshMessages();
    all.forEach((m) => this.seenIds.add(m.msgId));
    this.messageListeners.forEach((cb) => cb(all));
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
      if (!this.initialized) {
        await BleClient.initialize({ androidNeverForLocation: false });
        this.initialized = true;
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'BLE init failed' };
    }
  }

  async startScanning(): Promise<{ ok: boolean; error?: string }> {
    const init = await this.initialize();
    if (!init.ok) return init;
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

      return { ok: true };
    } catch (err) {
      this.scanning = false;
      return { ok: false, error: err instanceof Error ? err.message : 'BLE scan failed' };
    }
  }

  async stopScanning(): Promise<void> {
    if (!isBluetoothMeshSupported() || !this.scanning) return;
    try {
      await BleClient.stopLEScan();
    } catch {
      // Ignore stop errors
    } finally {
      this.scanning = false;
    }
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
