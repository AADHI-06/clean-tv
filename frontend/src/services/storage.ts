import { BUILT_IN_COLLECTIONS } from './config';
import { Collection, WallpaperMeta } from '../types';

/**
 * IndexedDB store for wallpapers.
 *
 * Memory policy: full-resolution blobs live in `images` and are only ever
 * read one at a time, as an object URL that the caller revokes. The gallery
 * reads from `thumbs` instead, which holds a downscaled JPEG per wallpaper,
 * so a 4K collection never lands in memory at once.
 */

const DB_NAME = 'personal-tv';
const DB_VERSION = 2;
const STORE_META = 'wallpaperMeta';
const STORE_IMAGES = 'images';
const STORE_THUMBS = 'thumbs';
const STORE_COLLECTIONS = 'collections';
const STORE_ICONS = 'icons';

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
export const THUMB_MAX_EDGE = 320;

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        const s = db.createObjectStore(STORE_META, { keyPath: 'id' });
        s.createIndex('collectionId', 'collectionId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_IMAGES)) db.createObjectStore(STORE_IMAGES);
      if (!db.objectStoreNames.contains(STORE_THUMBS)) db.createObjectStore(STORE_THUMBS);
      if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) db.createObjectStore(STORE_COLLECTIONS, { keyPath: 'id' });
      // v2: official app icons, keyed by shortcut id. Supplied by the user or
      // by the platform at runtime; none are bundled with the project.
      if (!db.objectStoreNames.contains(STORE_ICONS)) db.createObjectStore(STORE_ICONS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
  return dbPromise;
}

function tx<T>(db: IDBDatabase, stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let req: IDBRequest<T>;
    try {
      req = fn(t);
    } catch (e) {
      reject(e);
      return;
    }
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
    t.onabort = () => reject(t.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function ensureCollections(): Promise<Collection[]> {
  const db = await openDb();
  const existing = await tx<Collection[]>(db, [STORE_COLLECTIONS], 'readonly', (t) =>
    t.objectStore(STORE_COLLECTIONS).getAll() as IDBRequest<Collection[]>,
  );
  if (existing.length > 0) return existing;
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction([STORE_COLLECTIONS], 'readwrite');
    for (const c of BUILT_IN_COLLECTIONS) t.objectStore(STORE_COLLECTIONS).put(c);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
  return BUILT_IN_COLLECTIONS.map((c) => ({ ...c }));
}

export async function listCollections(): Promise<Collection[]> {
  const db = await openDb();
  return tx<Collection[]>(db, [STORE_COLLECTIONS], 'readonly', (t) =>
    t.objectStore(STORE_COLLECTIONS).getAll() as IDBRequest<Collection[]>,
  );
}

export async function putCollection(c: Collection): Promise<void> {
  const db = await openDb();
  await tx(db, [STORE_COLLECTIONS], 'readwrite', (t) => t.objectStore(STORE_COLLECTIONS).put(c) as IDBRequest<any>);
}

/** Deletes a user collection and moves its wallpapers to `fallbackId`. */
export async function deleteCollection(id: string, fallbackId = 'personal'): Promise<void> {
  const all = await listCollections();
  const target = all.find((c) => c.id === id);
  if (!target || target.builtIn) throw new Error('Built-in collections cannot be deleted.');
  const metas = await listWallpapers();
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction([STORE_META, STORE_COLLECTIONS], 'readwrite');
    for (const m of metas) {
      if (m.collectionId === id) t.objectStore(STORE_META).put({ ...m, collectionId: fallbackId });
    }
    t.objectStore(STORE_COLLECTIONS).delete(id);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function listWallpapers(collectionId?: string | null): Promise<WallpaperMeta[]> {
  const db = await openDb();
  const all = await tx<WallpaperMeta[]>(db, [STORE_META], 'readonly', (t) =>
    t.objectStore(STORE_META).getAll() as IDBRequest<WallpaperMeta[]>,
  );
  const filtered = collectionId ? all.filter((m) => m.collectionId === collectionId) : all;
  return filtered.sort((a, b) => a.addedAt - b.addedAt);
}

export interface AddResult {
  ok: boolean;
  meta?: WallpaperMeta;
  error?: string;
}

export async function addWallpaper(
  file: File,
  collectionId: string,
  source?: string,
): Promise<AddResult> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return { ok: false, error: `"${file.name}": ${file.type || 'unknown type'} is not a supported image format.` };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: `"${file.name}" is ${(file.size / 1048576).toFixed(1)} MB; the limit is ${MAX_IMAGE_BYTES / 1048576} MB.` };
  }
  let decoded: { width: number; height: number; thumb: Blob | null };
  try {
    decoded = await decodeAndThumbnail(file);
  } catch (e) {
    return { ok: false, error: `"${file.name}" could not be decoded as an image.` };
  }

  const meta: WallpaperMeta = {
    id: cryptoId(),
    name: file.name,
    collectionId,
    mimeType: file.type,
    size: file.size,
    width: decoded.width,
    height: decoded.height,
    addedAt: Date.now(),
    ...(source ? { source } : {}),
  };

  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction([STORE_META, STORE_IMAGES, STORE_THUMBS], 'readwrite');
      t.objectStore(STORE_META).put(meta);
      t.objectStore(STORE_IMAGES).put(file, meta.id);
      if (decoded.thumb) t.objectStore(STORE_THUMBS).put(decoded.thumb, meta.id);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } catch (e) {
    const err = e as DOMException | null;
    if (err && err.name === 'QuotaExceededError') {
      return { ok: false, error: 'Not enough storage left on the device for this wallpaper.' };
    }
    return { ok: false, error: `"${file.name}" could not be saved.` };
  }
  return { ok: true, meta };
}

export async function deleteWallpaper(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction([STORE_META, STORE_IMAGES, STORE_THUMBS], 'readwrite');
    t.objectStore(STORE_META).delete(id);
    t.objectStore(STORE_IMAGES).delete(id);
    t.objectStore(STORE_THUMBS).delete(id);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export async function moveWallpaper(id: string, collectionId: string): Promise<void> {
  const db = await openDb();
  const meta = await tx<WallpaperMeta | undefined>(db, [STORE_META], 'readonly', (t) =>
    t.objectStore(STORE_META).get(id) as IDBRequest<WallpaperMeta | undefined>,
  );
  if (!meta) return;
  await tx(db, [STORE_META], 'readwrite', (t) =>
    t.objectStore(STORE_META).put({ ...meta, collectionId }) as IDBRequest<any>,
  );
}

async function getBlob(store: string, id: string): Promise<Blob | null> {
  const db = await openDb();
  const b = await tx<Blob | undefined>(db, [store], 'readonly', (t) => t.objectStore(store).get(id) as IDBRequest<Blob | undefined>);
  return b ?? null;
}

export const getImageBlob = (id: string) => getBlob(STORE_IMAGES, id);
export const getIconBlob = (shortcutId: string) => getBlob(STORE_ICONS, shortcutId);
export const getThumbBlob = (id: string) => getBlob(STORE_THUMBS, id);

/**
 * Returns an object URL for one full-resolution wallpaper plus a release
 * function. Callers must release; the wallpaper service does so on every
 * transition, which is what keeps memory flat during a long slideshow.
 */
export async function loadWallpaperUrl(id: string): Promise<{ url: string; release: () => void } | null> {
  const blob = await getImageBlob(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  return { url, release: () => URL.revokeObjectURL(url) };
}

export const ACCEPTED_ICON_TYPES = [
  'image/png',
  'image/webp',
  'image/svg+xml',
  'image/jpeg',
  'image/x-icon',
  'image/vnd.microsoft.icon',
];
export const MAX_ICON_BYTES = 2 * 1024 * 1024;

/**
 * Stores an icon for one shortcut. Icons are not shipped with the project:
 * each is either supplied by the person who has the right to use it, or read
 * from the installed app by a platform adapter at runtime.
 */
export async function setIcon(shortcutId: string, file: File): Promise<{ ok: boolean; error?: string }> {
  if (!ACCEPTED_ICON_TYPES.includes(file.type)) {
    return { ok: false, error: `"${file.name}": ${file.type || 'unknown type'} is not a supported icon format.` };
  }
  if (file.size > MAX_ICON_BYTES) {
    return { ok: false, error: `"${file.name}" is larger than ${MAX_ICON_BYTES / 1048576} MB.` };
  }
  const db = await openDb();
  try {
    await tx(db, [STORE_ICONS], 'readwrite', (t) => t.objectStore(STORE_ICONS).put(file, shortcutId) as IDBRequest<any>);
  } catch {
    return { ok: false, error: `"${file.name}" could not be saved.` };
  }
  return { ok: true };
}

export async function deleteIcon(shortcutId: string): Promise<void> {
  const db = await openDb();
  await tx(db, [STORE_ICONS], 'readwrite', (t) => t.objectStore(STORE_ICONS).delete(shortcutId) as IDBRequest<any>);
}

/** Shortcut ids that currently have a stored icon. */
export async function listIconIds(): Promise<string[]> {
  const db = await openDb();
  const keys = await tx<IDBValidKey[]>(db, [STORE_ICONS], 'readonly', (t) =>
    t.objectStore(STORE_ICONS).getAllKeys() as IDBRequest<IDBValidKey[]>,
  );
  return keys.map(String);
}

export async function estimateUsage(): Promise<{ usageBytes: number | null; quotaBytes: number | null }> {
  try {
    if (navigator.storage?.estimate) {
      const e = await navigator.storage.estimate();
      return { usageBytes: e.usage ?? null, quotaBytes: e.quota ?? null };
    }
  } catch {
    /* ignore */
  }
  return { usageBytes: null, quotaBytes: null };
}

async function decodeAndThumbnail(file: File): Promise<{ width: number; height: number; thumb: Blob | null }> {
  // createImageBitmap avoids holding a decoded <img> in the document and is
  // available on the Chromium engines these TVs ship.
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    let thumb: Blob | null = null;
    try {
      const scale = Math.min(1, THUMB_MAX_EDGE / Math.max(width, height));
      const tw = Math.max(1, Math.round(width * scale));
      const th = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, tw, th);
        thumb = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.72));
      }
    } finally {
      bitmap.close();
    }
    return { width, height, thumb };
  }
  // Environment without createImageBitmap (e.g. tests): store without a thumb.
  return { width: 0, height: 0, thumb: null };
}

function cryptoId(): string {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return `wp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Test seam: close and forget the cached connection, so a test can delete
 * the database without the open handle blocking it.
 */
export async function __resetDbForTests(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  if (!pending) return;
  try {
    (await pending).close();
  } catch {
    /* already gone */
  }
}
