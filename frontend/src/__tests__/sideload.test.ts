import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importFromManifest, Manifest, readManifest, validateManifest } from '../services/sideload';
import * as store from '../services/storage';

const manifest = (items: { file: string; collection: string }[]): Manifest => ({
  kind: 'personal-tv-wallpaper-manifest',
  manifestVersion: 1,
  generatedAt: '2026-12-08T10:00:00+05:30',
  collections: ['nature'],
  items,
});

const jsonResponse = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

const blobResponse = (type = 'image/jpeg', status = 200) =>
  ({ ok: status < 400, status, blob: async () => new Blob([new Uint8Array(64)], { type }) }) as unknown as Response;

beforeEach(async () => {
  await store.__resetDbForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('personal-tv');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
});

describe('validateManifest', () => {
  it('accepts a well-formed manifest', () => {
    const r = validateManifest(manifest([{ file: 'a.jpg', collection: 'nature' }]));
    expect(r.status).toBe('ok');
  });

  it('treats a foreign document as simply absent', () => {
    expect(validateManifest({ hello: 'world' }).status).toBe('absent');
    expect(validateManifest(null).status).toBe('absent');
  });

  it('rejects an unsupported manifest version', () => {
    const r = validateManifest({ ...manifest([]), manifestVersion: 9 });
    expect(r.status).toBe('error');
  });

  it('drops entries that try to escape the published folder', () => {
    const r = validateManifest(
      manifest([
        { file: '../../etc/passwd', collection: 'nature' },
        { file: '/absolute.jpg', collection: 'nature' },
        { file: 'fine.jpg', collection: 'nature' },
      ]),
    );
    expect(r.status).toBe('ok');
    if (r.status === 'ok') expect(r.manifest.items.map((i) => i.file)).toEqual(['fine.jpg']);
  });

  it('drops malformed entries', () => {
    const r = validateManifest({ ...manifest([]), items: [{ file: 'a.jpg' }, 42, null] });
    if (r.status === 'ok') expect(r.manifest.items).toEqual([]);
  });
});

describe('readManifest', () => {
  it('reports absent when nothing is published', async () => {
    const f = vi.fn(async () => jsonResponse({}, 404));
    expect((await readManifest(f as unknown as typeof fetch)).status).toBe('absent');
  });

  it('reports absent when a dev server answers with HTML', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } }) as unknown as Response);
    expect((await readManifest(f as unknown as typeof fetch)).status).toBe('absent');
  });

  it('reports absent when the network is unavailable', async () => {
    const f = vi.fn(async () => { throw new Error('offline'); });
    expect((await readManifest(f as unknown as typeof fetch)).status).toBe('absent');
  });

  it('reports an error for a server failure', async () => {
    const f = vi.fn(async () => jsonResponse({}, 500));
    expect((await readManifest(f as unknown as typeof fetch)).status).toBe('error');
  });
});

describe('importFromManifest', () => {
  it('imports every item once', async () => {
    const f = vi.fn(async () => blobResponse());
    const summary = await importFromManifest(
      manifest([
        { file: 'a.jpg', collection: 'nature' },
        { file: 'b.jpg', collection: 'nature' },
      ]),
      { fetchImpl: f as unknown as typeof fetch },
    );
    expect(summary).toMatchObject({ imported: 2, skipped: 0 });
    expect(await store.listWallpapers()).toHaveLength(2);
  });

  it('is idempotent — a second run imports nothing', async () => {
    const f = vi.fn(async () => blobResponse());
    const m = manifest([{ file: 'a.jpg', collection: 'nature' }]);
    await importFromManifest(m, { fetchImpl: f as unknown as typeof fetch });
    const second = await importFromManifest(m, { fetchImpl: f as unknown as typeof fetch });
    expect(second).toMatchObject({ imported: 0, skipped: 1 });
    expect(await store.listWallpapers()).toHaveLength(1);
  });

  it('keeps going when one image fails', async () => {
    const f = vi.fn(async (url: string) =>
      String(url).includes('bad') ? blobResponse('image/jpeg', 404) : blobResponse(),
    );
    const summary = await importFromManifest(
      manifest([
        { file: 'bad.jpg', collection: 'nature' },
        { file: 'good.jpg', collection: 'nature' },
      ]),
      { fetchImpl: f as unknown as typeof fetch },
    );
    expect(summary.imported).toBe(1);
    expect(summary.failed).toHaveLength(1);
  });

  it('creates collections the manifest names', async () => {
    const f = vi.fn(async () => blobResponse());
    await store.ensureCollections();
    const m = { ...manifest([{ file: 'a.jpg', collection: 'road-trip' }]), collections: ['road-trip'] };
    await importFromManifest(m, { fetchImpl: f as unknown as typeof fetch, existingCollections: [] });
    const names = (await store.listCollections()).map((c) => c.name);
    expect(names).toContain('Road Trip');
  });

  it('reports progress as it goes', async () => {
    const f = vi.fn(async () => blobResponse());
    const seen: number[] = [];
    await importFromManifest(
      manifest([
        { file: 'a.jpg', collection: 'nature' },
        { file: 'b.jpg', collection: 'nature' },
      ]),
      { fetchImpl: f as unknown as typeof fetch, onProgress: (p) => seen.push(p.done) },
    );
    expect(seen).toEqual([1, 2]);
  });
});
