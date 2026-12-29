import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BluetoothMeshMessage, CrisisPin, OfflineMapMeta } from '../types';

interface CommonsGridDB extends DBSchema {
  meshQueue: {
    key: string;
    value: BluetoothMeshMessage;
    indexes: { 'by-created': string; 'by-synced': number };
  };
  offlinePins: {
    key: string;
    value: CrisisPin;
  };
  kvStore: {
    key: string;
    value: unknown;
  };
}

let dbPromise: Promise<IDBPDatabase<CommonsGridDB>> | null = null;

function getDb(): Promise<IDBPDatabase<CommonsGridDB>> {
  if (!dbPromise) {
    dbPromise = openDB<CommonsGridDB>('commonsgrid-db-v1', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('meshQueue')) {
          const meshStore = db.createObjectStore('meshQueue', { keyPath: 'msgId' });
          meshStore.createIndex('by-created', 'createdAt');
          meshStore.createIndex('by-synced', 'syncedToCloud');
        }
        if (!db.objectStoreNames.contains('offlinePins')) {
          db.createObjectStore('offlinePins', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('kvStore')) {
          db.createObjectStore('kvStore');
        }
      },
    });
  }
  return dbPromise;
}

export async function saveMeshMessage(msg: BluetoothMeshMessage): Promise<boolean> {
  const db = await getDb();
  const existing = await db.get('meshQueue', msg.msgId);
  if (existing) return false; // Deduplicated by msgId
  await db.put('meshQueue', msg);
  return true;
}

export async function getAllMeshMessages(): Promise<BluetoothMeshMessage[]> {
  const db = await getDb();
  const all = await db.getAll('meshQueue');
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function markMeshMessageSynced(msgId: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get('meshQueue', msgId);
  if (existing) {
    existing.syncedToCloud = true;
    await db.put('meshQueue', existing);
  }
}

export async function clearMeshMessages(): Promise<void> {
  const db = await getDb();
  await db.clear('meshQueue');
}

export async function saveOfflinePin(pin: CrisisPin): Promise<void> {
  const db = await getDb();
  await db.put('offlinePins', pin);
}

export async function getOfflinePins(): Promise<CrisisPin[]> {
  const db = await getDb();
  return db.getAll('offlinePins');
}

export async function deleteOfflinePin(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('offlinePins', id);
}

export async function saveOfflineMapMeta(meta: OfflineMapMeta): Promise<void> {
  const db = await getDb();
  await db.put('kvStore', meta, 'offlineMapMeta');
}

export async function getOfflineMapMeta(): Promise<OfflineMapMeta | null> {
  const db = await getDb();
  const val = await db.get('kvStore', 'offlineMapMeta');
  return (val as OfflineMapMeta) || null;
}

export async function clearOfflineMapMeta(): Promise<void> {
  const db = await getDb();
  await db.delete('kvStore', 'offlineMapMeta');
}
