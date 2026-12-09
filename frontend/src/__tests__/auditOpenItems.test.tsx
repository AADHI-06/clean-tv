/**
 * Regression tests for the follow-up items R1–R6 of the December 2026 audit
 * (documentation/audit-2026-12.md).
 */
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import App from '../App';
import { buildBackup } from '../services/backup';
import { defaultConfig } from '../services/config';
import { IconManifest, sha256Hex, syncIcons } from '../services/iconFeed';
import { Playlist } from '../services/playlist';
import { validateManifest } from '../services/sideload';
import * as store from '../services/storage';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = (ms = 150) => act(async () => sleep(ms));

async function mountApp() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(<App />));
  await settle();
}

function buttonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(container!.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
}

beforeEach(async () => {
  await store.__resetDbForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('personal-tv');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  localStorage.clear();
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.restoreAllMocks();
});

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const png = (name: string) => new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], name, { type: 'image/png' });

describe('R4 — shuffle never repeats across a pass boundary', () => {
  it('never shows the same wallpaper twice in a row', () => {
    // Deterministic PRNG (mulberry32) so a failure is reproducible.
    let seed = 42;
    const rng = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const p = new Playlist(['a', 'b', 'c'], 'shuffle', rng);
    let prev = p.currentId();
    for (let i = 0; i < 3000; i++) {
      const next = p.next();
      expect(next).not.toBe(prev);
      prev = next;
    }
  });

  it('still visits every wallpaper once per pass', () => {
    const p = new Playlist(['a', 'b', 'c', 'd'], 'shuffle', () => 0.999);
    for (let pass = 0; pass < 5; pass++) {
      const seen = new Set([p.currentId()]);
      for (let i = 0; i < 3; i++) seen.add(p.next());
      expect(seen.size).toBe(4);
      p.next();
    }
  });
});

describe('R6 — manifest collections cannot escape the published folder', () => {
  it('drops items and collections with an unsafe collection name', () => {
    const r = validateManifest({
      kind: 'personal-tv-wallpaper-manifest',
      manifestVersion: 1,
      collections: ['nature', '..', 'a/b', 'c\\d', ''],
      items: [
        { file: 'ok.jpg', collection: 'nature' },
        { file: 'x.jpg', collection: '..' },
        { file: 'y.jpg', collection: 'a/b' },
        { file: 'z.jpg', collection: 'c\\d' },
        { file: 'w.jpg', collection: ' ' },
      ],
    });
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.manifest.items.map((i) => i.file)).toEqual(['ok.jpg']);
    expect(r.manifest.collections).toEqual(['nature']);
  });
});

describe('R5 — published icon bytes are checked against the manifest hash', () => {
  const ABC_SHA = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const fetchAbc = (async () =>
    new Response('abc', { headers: { 'content-type': 'image/png' } })) as unknown as typeof fetch;
  const manifest = (sha256: string): IconManifest => ({
    kind: 'personal-tv-icon-manifest',
    manifestVersion: 1,
    generatedAt: '',
    items: [{ shortcut: 'netflix', file: 'netflix.png', sha256 }],
  });

  it('can hash in this environment (otherwise the tests below prove nothing)', async () => {
    expect(await sha256Hex(new Blob(['abc']))).toBe(ABC_SHA);
  });

  it('stores an icon whose bytes match', async () => {
    const s = memoryStorage();
    const summary = await syncIcons(manifest(ABC_SHA), fetchAbc, s);
    expect(summary.updated).toEqual(['netflix']);
    expect(await store.getIconBlob('netflix')).not.toBeNull();
  });

  it('refuses bytes that do not match, and does not remember the hash', async () => {
    const s = memoryStorage();
    const wrong = 'f'.repeat(64);
    const summary = await syncIcons(manifest(wrong), fetchAbc, s);
    expect(summary.updated).toEqual([]);
    expect(summary.failed[0]).toMatch(/does not match/);
    expect(await store.getIconBlob('netflix')).toBeNull();
    expect(s.getItem('personal-tv:icon-sha:v1') ?? '').not.toContain(wrong);
  });
});

describe('R1 — a library whose images are all missing does not spin', () => {
  it("stops reading after one pass through the playlist", { timeout: 30_000 }, async () => {
    for (const n of ['a.png', 'b.png', 'c.png']) expect((await store.addWallpaper(png(n), 'nature')).ok).toBe(true);
    const db = await store.openDb();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(['images'], 'readwrite');
      t.objectStore('images').clear();
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });

    const get = vi.spyOn(IDBObjectStore.prototype, 'get');
    const imageReads = () => get.mock.contexts.filter((c) => (c as IDBObjectStore).name === 'images').length;

    await mountApp();
    // Wait (generously, the suite runs files in parallel) for one full pass:
    // each of the three wallpapers is tried once.
    for (let waited = 0; imageReads() < 3 && waited < 15_000; waited += 100) await settle(100);
    expect(imageReads()).toBe(3);
    // Without the bound the loop keeps going; with it, nothing more is read.
    await settle(2000);
    expect(imageReads()).toBe(3);
  });
});

describe('R2 — wallpaper selection follows a move', () => {
  it('offers moves relative to the new collection, not the old one', async () => {
    expect((await store.addWallpaper(png('beach.png'), 'personal')).ok).toBe(true);
    await mountApp();
    act(() => buttonByText('Change / Add Wallpaper')!.click());
    await settle();

    act(() => container!.querySelector<HTMLButtonElement>('[aria-label="beach.png"]')!.click());
    expect(buttonByText('Move to Space')).toBeDefined();
    expect(buttonByText('Move to Personal')).toBeUndefined();

    await act(async () => {
      buttonByText('Move to Space')!.click();
      await sleep(150);
    });
    expect(buttonByText('Move to Space')).toBeUndefined();
    expect(buttonByText('Move to Personal')).toBeDefined();
  });
});

describe('R3 — importing a configuration runs once per confirmation', () => {
  it('ignores a second OK pressed before the dialog closes', async () => {
    await mountApp();
    act(() => container!.querySelector<HTMLButtonElement>('[aria-label="Settings"]')!.click());
    await settle();
    act(() => buttonByText('Dashboard preferences')!.click());
    await settle();

    const input = container!.querySelector<HTMLInputElement>('input[type="file"][accept*="json"]')!;
    const backup = buildBackup(defaultConfig(), [{ id: 'trips', name: 'Trips', builtIn: false }], []);
    const file = new File([JSON.stringify(backup)], 'b.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(50);
    });

    const confirm = Array.from(container!.querySelectorAll('button')).find((b) => b.textContent === 'Import')!;
    expect(confirm).toBeDefined();
    await act(async () => {
      confirm.click();
      confirm.click();
      await sleep(200);
    });
    const restored = (container!.textContent!.match(/Settings restored\./g) ?? []).length;
    expect(restored).toBe(1);
  });
});
