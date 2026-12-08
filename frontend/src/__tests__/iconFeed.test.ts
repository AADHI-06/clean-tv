import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IconManifest, readIconManifest, syncIcons, validateIconManifest } from '../services/iconFeed';
import * as store from '../services/storage';

const manifest = (items: { shortcut: string; file: string; sha256: string }[]): IconManifest => ({
  kind: 'personal-tv-icon-manifest',
  manifestVersion: 1,
  generatedAt: '2026-12-08T10:00:00+05:30',
  items,
});

const jsonResponse = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

const iconResponse = (type = 'image/png', status = 200) =>
  ({ ok: status < 400, status, blob: async () => new Blob([new Uint8Array(128)], { type }) }) as unknown as Response;

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  } as unknown as Storage;
}

beforeEach(async () => {
  await store.__resetDbForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('personal-tv');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
});

describe('validateIconManifest', () => {
  it('accepts a well-formed manifest', () => {
    expect(validateIconManifest(manifest([{ shortcut: 'netflix', file: 'netflix.png', sha256: 'abc' }])).status).toBe('ok');
  });

  it('treats an unrelated document as absent', () => {
    expect(validateIconManifest({ hello: 1 }).status).toBe('absent');
    expect(validateIconManifest(null).status).toBe('absent');
  });

  it('rejects a future manifest version', () => {
    expect(validateIconManifest({ ...manifest([]), manifestVersion: 4 }).status).toBe('error');
  });

  it('drops entries with a path in the filename', () => {
    const r = validateIconManifest(
      manifest([
        { shortcut: 'a', file: '../escape.png', sha256: 'x' },
        { shortcut: 'b', file: 'sub/dir.png', sha256: 'x' },
        { shortcut: 'netflix', file: 'netflix.png', sha256: 'x' },
      ]),
    );
    if (r.status === 'ok') expect(r.manifest.items.map((i) => i.shortcut)).toEqual(['netflix']);
  });
});

describe('readIconManifest', () => {
  it('is absent when nothing has been published', async () => {
    const f = vi.fn(async () => jsonResponse({}, 404));
    expect((await readIconManifest(f as unknown as typeof fetch)).status).toBe('absent');
  });

  it('is absent when offline', async () => {
    const f = vi.fn(async () => { throw new Error('offline'); });
    expect((await readIconManifest(f as unknown as typeof fetch)).status).toBe('absent');
  });

  it('reports a server error', async () => {
    const f = vi.fn(async () => jsonResponse({}, 500));
    expect((await readIconManifest(f as unknown as typeof fetch)).status).toBe('error');
  });
});

describe('syncIcons', () => {
  it('downloads an icon it has never seen', async () => {
    const f = vi.fn(async () => iconResponse());
    const s = memoryStorage();
    const summary = await syncIcons(manifest([{ shortcut: 'netflix', file: 'netflix.png', sha256: 'h1' }]), f as unknown as typeof fetch, s);
    expect(summary.updated).toEqual(['netflix']);
    expect(await store.getIconBlob('netflix')).not.toBeNull();
  });

  it('skips an icon whose published hash has not moved', async () => {
    const f = vi.fn(async () => iconResponse());
    const s = memoryStorage();
    const m = manifest([{ shortcut: 'netflix', file: 'netflix.png', sha256: 'h1' }]);
    await syncIcons(m, f as unknown as typeof fetch, s);
    const second = await syncIcons(m, f as unknown as typeof fetch, s);
    expect(second).toMatchObject({ updated: [], unchanged: ['netflix'] });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('re-downloads when the publisher changes the artwork', async () => {
    const f = vi.fn(async () => iconResponse());
    const s = memoryStorage();
    await syncIcons(manifest([{ shortcut: 'netflix', file: 'netflix.png', sha256: 'h1' }]), f as unknown as typeof fetch, s);
    const after = await syncIcons(manifest([{ shortcut: 'netflix', file: 'netflix.png', sha256: 'h2' }]), f as unknown as typeof fetch, s);
    expect(after.updated).toEqual(['netflix']);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('re-downloads when the hash is remembered but the icon is gone', async () => {
    const f = vi.fn(async () => iconResponse());
    const s = memoryStorage();
    const m = manifest([{ shortcut: 'netflix', file: 'netflix.png', sha256: 'h1' }]);
    await syncIcons(m, f as unknown as typeof fetch, s);
    await store.deleteIcon('netflix');
    const again = await syncIcons(m, f as unknown as typeof fetch, s);
    expect(again.updated).toEqual(['netflix']);
  });

  it('keeps going when one icon fails', async () => {
    const f = vi.fn(async (url: string) => (String(url).includes('bad') ? iconResponse('image/png', 404) : iconResponse()));
    const summary = await syncIcons(
      manifest([
        { shortcut: 'a', file: 'bad.png', sha256: 'h' },
        { shortcut: 'netflix', file: 'netflix.png', sha256: 'h' },
      ]),
      f as unknown as typeof fetch,
      memoryStorage(),
    );
    expect(summary.updated).toEqual(['netflix']);
    expect(summary.failed).toHaveLength(1);
  });

  it('rejects an icon the browser cannot store', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob(['x'], { type: 'text/plain' }) }) as unknown as Response);
    const summary = await syncIcons(manifest([{ shortcut: 'netflix', file: 'netflix.txt', sha256: 'h' }]), f as unknown as typeof fetch, memoryStorage());
    expect(summary.updated).toEqual([]);
    expect(summary.failed).toHaveLength(1);
  });
});
