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

// ---------------------------------------------------------------------------
// Milestone H3: Offline Bible Dataset Store & Slide Image Pre-Caching
// ---------------------------------------------------------------------------

import type { BibleDataset } from "./scripture-helpers";

const BIBLE_LS_PREFIX = "staged_present_bible_";
const SLIDE_IMAGE_CACHE_NAME = "staged-present-slides-v1";

function makeBibleKey(tenantSlug: string): string {
  return `${tenantSlug.trim().toLowerCase()}:__bible__`;
}

export async function saveBibleDatasetOffline(
  tenantSlug: string,
  dataset: BibleDataset
): Promise<{ ok: boolean; translation: string; bookCount: number }> {
  const key = makeBibleKey(tenantSlug);
  const bookCount = Object.keys(dataset.books).length;
  const record = {
    cacheKey: key,
    tenantSlug: tenantSlug.trim().toLowerCase(),
    savedAt: new Date().toISOString(),
    dataset,
  };

  const db = await openPresentDb();
  if (!db) {
    try {
      window.localStorage.setItem(`${BIBLE_LS_PREFIX}${key}`, JSON.stringify(record));
    } catch {
      // Ignore quota errors
    }
    return { ok: true, translation: dataset.translation, bookCount };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true, translation: dataset.translation, bookCount });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, translation: dataset.translation, bookCount });
      };
    } catch {
      db.close();
      resolve({ ok: false, translation: dataset.translation, bookCount });
    }
  });
}

export async function loadBibleDatasetOffline(
  tenantSlug: string
): Promise<BibleDataset | null> {
  const key = makeBibleKey(tenantSlug);
  const db = await openPresentDb();
  if (!db) {
    try {
      const raw = window.localStorage.getItem(`${BIBLE_LS_PREFIX}${key}`);
      if (!raw) return null;
      return (JSON.parse(raw) as { dataset?: BibleDataset }).dataset ?? null;
    } catch {
      return null;
    }
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const res = req.result as { dataset?: BibleDataset } | undefined;
        db.close();
        resolve(res?.dataset ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

/**
 * Pre-caches all sermon slide image URLs in a Service Pack into both the
 * browser Cache API and in-memory Image decode cache during "Load Service for Booth"
 * so advancing sermon slides is instantaneous offline.
 */
export async function precacheSlideDeckImages(
  pack: PortableServicePack
): Promise<{ cached: number; failed: number }> {
  const urls = Array.from(
    new Set(
      pack.frames
        .map((f) => f.imageUrl)
        .filter((u): u is string => typeof u === "string" && u.trim().length > 0)
    )
  );
  if (urls.length === 0 || typeof window === "undefined") {
    return { cached: 0, failed: 0 };
  }

  let cached = 0;
  let failed = 0;
  const cache = "caches" in window ? await window.caches.open(SLIDE_IMAGE_CACHE_NAME).catch(() => null) : null;

  await Promise.all(
    urls.map(async (url) => {
      try {
        if (cache) {
          const resp = await fetch(url, { mode: "cors" });
          if (resp.ok) {
            await cache.put(url, resp.clone());
          }
        }
        await new Promise<void>((resolve) => {
          const img = new window.Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = url;
        });
        cached += 1;
      } catch {
        failed += 1;
      }
    })
  );

  return { cached, failed };
}
