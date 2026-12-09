import { readBlobBytes } from './blobs';
import { getIconBlob, setIcon } from './storage';

/**
 * Keeps shortcut icons in step with what each application publishes.
 *
 * The laptop manager resolves every linked shortcut from the site that owns
 * it, downloads the icon and publishes it with a manifest carrying each
 * file's SHA-256. The dashboard compares those hashes with what it already
 * stored and downloads only what actually changed — so when a brand
 * redesigns its icon, the next check swaps it on the television, and an
 * unchanged icon costs one small JSON request.
 *
 * No artwork is bundled with the project; everything here arrives at runtime
 * from a source the operator chose.
 */

export const ICON_MANIFEST_URL = './icons/manifest.json';
const SHA_KEY = 'personal-tv:icon-sha:v1';

/** How often the dashboard re-checks the manifest. Icons change rarely, so
 *  this is deliberately infrequent; the Preferences screen has a manual check. */
export const ICON_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface IconManifestItem {
  shortcut: string;
  file: string;
  sha256: string;
  url?: string;
  updatedAt?: string;
}

export interface IconManifest {
  kind: 'personal-tv-icon-manifest';
  manifestVersion: 1;
  generatedAt: string;
  items: IconManifestItem[];
}

export type IconManifestResult =
  | { status: 'ok'; manifest: IconManifest }
  | { status: 'absent' }
  | { status: 'error'; message: string };

export interface IconSyncSummary {
  updated: string[];
  unchanged: string[];
  failed: string[];
}

function readShaMap(storage: Storage = localStorage): Record<string, string> {
  try {
    const raw = storage.getItem(SHA_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeShaMap(map: Record<string, string>, storage: Storage = localStorage): void {
  try {
    storage.setItem(SHA_KEY, JSON.stringify(map));
  } catch {
    /* best effort: a lost hash only costs one extra download */
  }
}

export function validateIconManifest(body: unknown): IconManifestResult {
  if (!body || typeof body !== 'object') return { status: 'absent' };
  const raw = body as Record<string, any>;
  if (raw.kind !== 'personal-tv-icon-manifest') return { status: 'absent' };
  if (raw.manifestVersion !== 1) {
    return { status: 'error', message: `Icon manifest version ${String(raw.manifestVersion)} is not supported.` };
  }
  const items: IconManifestItem[] = Array.isArray(raw.items)
    ? raw.items
        .filter((i: any) => i && typeof i.shortcut === 'string' && typeof i.file === 'string' && typeof i.sha256 === 'string')
        // Never follow a path out of the published folder.
        .filter((i: any) => !i.file.includes('/') && !i.file.includes('..'))
        .map((i: any) => ({
          shortcut: i.shortcut,
          file: i.file,
          sha256: i.sha256,
          url: typeof i.url === 'string' ? i.url : undefined,
          updatedAt: typeof i.updatedAt === 'string' ? i.updatedAt : undefined,
        }))
    : [];
  return {
    status: 'ok',
    manifest: {
      kind: 'personal-tv-icon-manifest',
      manifestVersion: 1,
      generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : '',
      items,
    },
  };
}

export async function readIconManifest(fetchImpl: typeof fetch = fetch): Promise<IconManifestResult> {
  let res: Response;
  try {
    res = await fetchImpl(ICON_MANIFEST_URL, { cache: 'no-cache' });
  } catch {
    return { status: 'absent' };
  }
  if (res.status === 404) return { status: 'absent' };
  if (!res.ok) return { status: 'error', message: `Icon manifest returned ${res.status}.` };
  try {
    return validateIconManifest(await res.json());
  } catch {
    return { status: 'absent' };
  }
}

const SHA256_HEX = /^[0-9a-f]{64}$/i;

/**
 * SHA-256 of a blob as lowercase hex, or null when this browser cannot say.
 * `crypto.subtle` exists only in secure contexts, and a television loading
 * the dashboard from `http://<LAN address>` is not one, so verification is
 * best effort rather than a requirement.
 */
export async function sha256Hex(blob: Blob): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  try {
    const digest = await subtle.digest('SHA-256', await readBlobBytes(blob));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/**
 * Downloads any icon whose published hash differs from the stored one.
 * When the browser can hash, the bytes must match the published SHA-256
 * before they are stored and the hash recorded; otherwise a stale or
 * half-written response would be remembered as current and never retried.
 * A single failure never blocks the rest.
 */
export async function syncIcons(
  manifest: IconManifest,
  fetchImpl: typeof fetch = fetch,
  storage: Storage = localStorage,
): Promise<IconSyncSummary> {
  const known = readShaMap(storage);
  const summary: IconSyncSummary = { updated: [], unchanged: [], failed: [] };

  for (const item of manifest.items) {
    // A recorded hash only counts if the icon is really still in storage.
    if (known[item.shortcut] === item.sha256 && (await getIconBlob(item.shortcut))) {
      summary.unchanged.push(item.shortcut);
      continue;
    }
    try {
      const res = await fetchImpl(`./icons/${encodeURIComponent(item.file)}`, { cache: 'no-cache' });
      if (!res.ok) {
        summary.failed.push(`${item.shortcut}: HTTP ${res.status}`);
        continue;
      }
      const blob = await res.blob();
      if (SHA256_HEX.test(item.sha256)) {
        const actual = await sha256Hex(blob);
        if (actual !== null && actual !== item.sha256.toLowerCase()) {
          summary.failed.push(`${item.shortcut}: downloaded file does not match the published hash`);
          continue;
        }
      }
      const file = new File([blob], item.file, { type: blob.type || guessType(item.file) });
      const stored = await setIcon(item.shortcut, file);
      if (!stored.ok) {
        summary.failed.push(`${item.shortcut}: ${stored.error ?? 'could not be saved'}`);
        continue;
      }
      known[item.shortcut] = item.sha256;
      summary.updated.push(item.shortcut);
    } catch {
      summary.failed.push(`${item.shortcut}: could not be downloaded`);
    }
  }

  writeShaMap(known, storage);
  return summary;
}

function guessType(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'ico') return 'image/x-icon';
  return 'image/png';
}
