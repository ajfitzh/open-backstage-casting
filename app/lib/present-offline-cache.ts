// app/lib/present-offline-cache.ts
// Lightweight IndexedDB cache wrapper for Milestone H2 so clicking
// "Load Service for Booth" stores the full PortableServicePack locally and
// enables <16ms zero-internet multi-screen BroadcastChannel sync.

import type { PortableServicePack } from "./worship-presenter-helpers";

const DB_NAME = "staged_present_offline_v1";
const DB_VERSION = 1;
const STORE_NAME = "service_packs";

export interface CachedServicePackRecord {
  cacheKey: string;
  tenantSlug: string;
  serviceId: string;
  title: string;
  savedAt: string;
  frameCount: number;
  pack: PortableServicePack;
}

function makePackKey(tenantSlug: string, serviceId: string): string {
  return `${tenantSlug.trim().toLowerCase()}:${serviceId.trim()}`;
}

function makeLatestKey(tenantSlug: string): string {
  return `${tenantSlug.trim().toLowerCase()}:__latest__`;
}

function openPresentDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "cacheKey" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeLocalStorageFallback(key: string, record: CachedServicePackRecord): void {
  try {
    window.localStorage.setItem(`staged_present_${key}`, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors in fallback mode.
  }
}

function readLocalStorageFallback(key: string): CachedServicePackRecord | null {
  try {
    const raw = window.localStorage.getItem(`staged_present_${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedServicePackRecord;
  } catch {
    return null;
  }
}

export async function saveServicePackOffline(pack: PortableServicePack): Promise<{
  ok: boolean;
  storage: "indexeddb" | "localstorage";
  bytes: number;
  savedAt: string;
}> {
  const savedAt = new Date().toISOString();
  const packKey = makePackKey(pack.tenantSlug, pack.service.id);
  const latestKey = makeLatestKey(pack.tenantSlug);
  const bytes = new Blob([JSON.stringify(pack)]).size;

  const record: CachedServicePackRecord = {
    cacheKey: packKey,
    tenantSlug: pack.tenantSlug,
    serviceId: pack.service.id,
    title: pack.service.title,
    savedAt,
    frameCount: pack.frames.length,
    pack,
  };

  const latestRecord: CachedServicePackRecord = {
    ...record,
    cacheKey: latestKey,
  };

  const db = await openPresentDb();
  if (!db) {
    writeLocalStorageFallback(packKey, record);
    writeLocalStorageFallback(latestKey, latestRecord);
    return { ok: true, storage: "localstorage", bytes, savedAt };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      store.put(latestRecord);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true, storage: "indexeddb", bytes, savedAt });
      };
      tx.onerror = () => {
        db.close();
        writeLocalStorageFallback(packKey, record);
        writeLocalStorageFallback(latestKey, latestRecord);
        resolve({ ok: true, storage: "localstorage", bytes, savedAt });
      };
    } catch {
      db.close();
      writeLocalStorageFallback(packKey, record);
      writeLocalStorageFallback(latestKey, latestRecord);
      resolve({ ok: true, storage: "localstorage", bytes, savedAt });
    }
  });
}

export async function loadServicePackOffline(
  tenantSlug: string,
  serviceId?: string
): Promise<PortableServicePack | null> {
  const targetKey = serviceId?.trim()
    ? makePackKey(tenantSlug, serviceId)
    : makeLatestKey(tenantSlug);

  const db = await openPresentDb();
  if (!db) {
    return readLocalStorageFallback(targetKey)?.pack ?? null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(targetKey);
      req.onsuccess = () => {
        const result = req.result as CachedServicePackRecord | undefined;
        db.close();
        if (result?.pack) {
          resolve(result.pack);
          return;
        }
        resolve(readLocalStorageFallback(targetKey)?.pack ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(readLocalStorageFallback(targetKey)?.pack ?? null);
      };
    } catch {
      db.close();
      resolve(readLocalStorageFallback(targetKey)?.pack ?? null);
    }
  });
}
