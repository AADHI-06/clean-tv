import { beforeEach, describe, expect, it } from 'vitest';
import * as store from '../services/storage';

function fileOf(name: string, type = 'image/jpeg', bytes = 1024): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

beforeEach(async () => {
  await store.__resetDbForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('personal-tv');
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
});

describe('collections', () => {
  it('seeds the five default collections once', async () => {
    const first = await store.ensureCollections();
    expect(first.map((c) => c.id).sort()).toEqual(['abstract', 'architecture', 'nature', 'personal', 'space']);
    const second = await store.ensureCollections();
    expect(second).toHaveLength(5);
  });

  it('refuses to delete a built-in collection', async () => {
    await store.ensureCollections();
    await expect(store.deleteCollection('nature')).rejects.toThrow(/Built-in/);
  });

  it('moves wallpapers out of a deleted user collection', async () => {
    await store.ensureCollections();
    await store.putCollection({ id: 'trip', name: 'Trip', builtIn: false });
    const added = await store.addWallpaper(fileOf('x.jpg'), 'trip');
    expect(added.ok).toBe(true);
    await store.deleteCollection('trip');
    const all = await store.listWallpapers();
    expect(all[0].collectionId).toBe('personal');
    expect((await store.listCollections()).some((c) => c.id === 'trip')).toBe(false);
  });
});

describe('wallpaper validation', () => {
  it('rejects a non-image type', async () => {
    const r = await store.addWallpaper(fileOf('notes.txt', 'text/plain'), 'personal');
    expect(r.ok).toBe(false);
    expect(r.error).toContain('not a supported image format');
  });

  it('rejects an oversized file', async () => {
    const big = new File([new Uint8Array(10)], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: store.MAX_IMAGE_BYTES + 1 });
    const r = await store.addWallpaper(big, 'personal');
    expect(r.ok).toBe(false);
    expect(r.error).toContain('limit');
  });

  it('accepts the documented formats', async () => {
    for (const type of store.ACCEPTED_TYPES) {
      const r = await store.addWallpaper(fileOf(`a.${type.split('/')[1]}`, type), 'personal');
      expect(r.ok).toBe(true);
    }
  });
});

describe('wallpaper lifecycle', () => {
  it('adds, lists by collection, moves and deletes', async () => {
    await store.ensureCollections();
    const a = await store.addWallpaper(fileOf('a.jpg'), 'nature');
    const b = await store.addWallpaper(fileOf('b.jpg'), 'space');
    expect(a.ok && b.ok).toBe(true);

    expect(await store.listWallpapers('nature')).toHaveLength(1);
    expect(await store.listWallpapers()).toHaveLength(2);

    await store.moveWallpaper(a.meta!.id, 'space');
    expect(await store.listWallpapers('space')).toHaveLength(2);

    await store.deleteWallpaper(a.meta!.id);
    expect(await store.listWallpapers()).toHaveLength(1);
    expect(await store.getImageBlob(a.meta!.id)).toBeNull();
  });

  it('returns null for a wallpaper that is not there', async () => {
    expect(await store.loadWallpaperUrl('missing')).toBeNull();
  });

  it('ignores a move of an unknown wallpaper', async () => {
    await expect(store.moveWallpaper('nope', 'nature')).resolves.toBeUndefined();
  });
});

describe('app icons', () => {
  const icon = (type = 'image/png', bytes = 512) => new File([new Uint8Array(bytes)], 'icon.png', { type });

  it('stores and reads an icon per shortcut', async () => {
    const res = await store.setIcon('netflix', icon());
    expect(res.ok).toBe(true);
    expect(await store.getIconBlob('netflix')).not.toBeNull();
    expect(await store.listIconIds()).toEqual(['netflix']);
  });

  it('replaces an existing icon rather than duplicating it', async () => {
    await store.setIcon('netflix', icon());
    await store.setIcon('netflix', icon('image/webp'));
    expect(await store.listIconIds()).toEqual(['netflix']);
  });

  it('returns null when a shortcut has no icon', async () => {
    expect(await store.getIconBlob('youtube')).toBeNull();
  });

  it('rejects an unsupported icon format', async () => {
    const res = await store.setIcon('youtube', new File(['x'], 'i.txt', { type: 'text/plain' }));
    expect(res.ok).toBe(false);
    expect(res.error).toContain('not a supported icon format');
  });

  it('rejects an oversized icon', async () => {
    const big = icon('image/png', 8);
    Object.defineProperty(big, 'size', { value: store.MAX_ICON_BYTES + 1 });
    const res = await store.setIcon('youtube', big);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('larger than');
  });

  it('removes an icon', async () => {
    await store.setIcon('netflix', icon());
    await store.deleteIcon('netflix');
    expect(await store.listIconIds()).toEqual([]);
  });
});
