import { addWallpaper, listWallpapers, putCollection } from './storage';
import { Collection } from '../types';

/**
 * Importing a wallpaper library prepared on a laptop.
 *
 * `laptop-manager/main.py wallpaper publish` copies the library into the
 * frontend's public folder and writes a manifest beside it. The dashboard
 * reads that manifest and pulls the images into IndexedDB, so a library
 * curated on a laptop ends up on the television without anyone picking files
 * one at a time through a remote control.
 *
 * Imports are idempotent: each image records the manifest path it came from,
 * and an image already imported from that path is skipped rather than
 * duplicated.
 */

export const MANIFEST_URL = './wallpapers/manifest.json';

export interface ManifestItem {
  file: string;
  collection: string;
  size?: number;
}

export interface Manifest {
  kind: 'personal-tv-wallpaper-manifest';
  manifestVersion: 1;
  generatedAt: string;
  collections: string[];
  items: ManifestItem[];
}

export type ManifestResult =
  | { status: 'ok'; manifest: Manifest }
  | { status: 'absent' }
  | { status: 'error'; message: string };

/** Reads the published manifest. A missing manifest is not an error: most
 *  installations will not have published one. */
export async function readManifest(fetchImpl: typeof fetch = fetch): Promise<ManifestResult> {
  let res: Response;
  try {
    res = await fetchImpl(MANIFEST_URL, { cache: 'no-cache' });
  } catch {
    return { status: 'absent' };
  }
  if (res.status === 404) return { status: 'absent' };
  if (!res.ok) return { status: 'error', message: `Library manifest returned ${res.status}.` };

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    // A dev server often answers an unknown path with index.html.
    return { status: 'absent' };
  }
  return validateManifest(body);
}

export function validateManifest(body: unknown): ManifestResult {
  if (!body || typeof body !== 'object') return { status: 'absent' };
  const raw = body as Record<string, any>;
  if (raw.kind !== 'personal-tv-wallpaper-manifest') return { status: 'absent' };
  if (raw.manifestVersion !== 1) {
    return { status: 'error', message: `Library manifest version ${String(raw.manifestVersion)} is not supported.` };
  }
  const items: ManifestItem[] = Array.isArray(raw.items)
    ? raw.items
        .filter((i: any) => i && typeof i.file === 'string' && typeof i.collection === 'string')
        // Reject anything trying to climb out of the published folder. Both
        // parts end up in the fetched URL, so both are checked.
        .filter((i: any) => !i.file.includes('..') && !i.file.startsWith('/') && isSafeCollection(i.collection))
        .map((i: any) => ({ file: i.file, collection: i.collection, size: typeof i.size === 'number' ? i.size : undefined }))
    : [];
  const collections: string[] = Array.isArray(raw.collections)
    ? raw.collections.filter((c: any) => typeof c === 'string' && isSafeCollection(c))
    : [];
  return {
    status: 'ok',
    manifest: {
      kind: 'personal-tv-wallpaper-manifest',
      manifestVersion: 1,
      generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : '',
      collections,
      items,
    },
  };
}

/** A collection is one folder name: never empty, never `.`/`..`, no separators. */
export function isSafeCollection(name: string): boolean {
  return name.trim() !== '' && name !== '.' && name !== '..' && !/[\\/]/.test(name);
}

export interface ImportProgress {
  done: number;
  total: number;
  current: string;
}

export interface ImportSummary {
  imported: number;
  skipped: number;
  failed: string[];
}

/**
 * Pulls every manifest item not already present. Images are fetched and
 * stored one at a time so a large library never holds more than one file in
 * memory, and a single bad image does not abort the run.
 */
export async function importFromManifest(
  manifest: Manifest,
  options: {
    onProgress?: (p: ImportProgress) => void;
    fetchImpl?: typeof fetch;
    existingCollections?: Collection[];
  } = {},
): Promise<ImportSummary> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const known = new Set((await listWallpapers()).map((w) => w.source).filter(Boolean) as string[]);

  const existing = new Set((options.existingCollections ?? []).map((c) => c.id));
  for (const id of manifest.collections) {
    if (!existing.has(id)) {
      await putCollection({ id, name: titleCase(id), builtIn: false }).catch(() => undefined);
      existing.add(id);
    }
  }

  const summary: ImportSummary = { imported: 0, skipped: 0, failed: [] };
  let done = 0;

  for (const item of manifest.items) {
    const source = `${item.collection}/${item.file}`;
    done += 1;
    options.onProgress?.({ done, total: manifest.items.length, current: item.file });

    if (known.has(source)) {
      summary.skipped += 1;
      continue;
    }
    try {
      const res = await fetchImpl(`./wallpapers/${encodeURIComponent(item.collection)}/${encodeURIComponent(item.file)}`);
      if (!res.ok) {
        summary.failed.push(`${item.file}: HTTP ${res.status}`);
        continue;
      }
      const blob = await res.blob();
      const file = new File([blob], item.file, { type: blob.type || guessType(item.file) });
      const added = await addWallpaper(file, item.collection, source);
      if (added.ok) {
        summary.imported += 1;
        known.add(source);
      } else {
        summary.failed.push(added.error ?? item.file);
      }
    } catch {
      summary.failed.push(`${item.file}: could not be read`);
    }
  }

  return summary;
}

function guessType(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'avif') return 'image/avif';
  return 'image/jpeg';
}

function titleCase(id: string): string {
  return id
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
