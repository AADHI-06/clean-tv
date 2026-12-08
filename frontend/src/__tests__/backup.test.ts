import { describe, expect, it } from 'vitest';
import { backupFilename, buildBackup, parseBackup } from '../services/backup';
import { defaultConfig } from '../services/config';

const sample = () =>
  buildBackup(defaultConfig(), [{ id: 'nature', name: 'Nature', builtIn: true }], [
    { id: 'w1', name: 'a.jpg', collectionId: 'nature', mimeType: 'image/jpeg', size: 10, width: 1920, height: 1080, addedAt: 1 },
  ]);

describe('backup round trip', () => {
  it('parses what it builds', () => {
    const parsed = parseBackup(JSON.stringify(sample()));
    expect(parsed.ok).toBe(true);
    expect(parsed.backup?.collections).toHaveLength(1);
    expect(parsed.backup?.wallpaperMeta).toHaveLength(1);
    expect(parsed.backup?.config.wallpaper.intervalMinutes).toBe(5);
  });

  it('accepts an already-parsed object', () => {
    expect(parseBackup(sample()).ok).toBe(true);
  });
});

describe('backup validation', () => {
  it('rejects invalid JSON', () => {
    const r = parseBackup('{oops');
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toContain('JSON');
  });

  it('rejects a file that is not a Personal TV backup', () => {
    const r = parseBackup(JSON.stringify({ hello: 'world' }));
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toContain('not a Personal TV backup');
  });

  it('rejects an unsupported backup version', () => {
    const r = parseBackup(JSON.stringify({ ...sample(), backupVersion: 7 }));
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toContain('not supported');
  });

  it('repairs a damaged config instead of discarding the backup', () => {
    const bad = { ...sample(), config: { wallpaper: { intervalMinutes: -5 }, clock: { format: 'wrist-sundial' } } };
    const r = parseBackup(JSON.stringify(bad));
    expect(r.ok).toBe(true);
    expect(r.backup?.config.clock.format).toBe('12h');
    expect(r.issues.length).toBeGreaterThan(0);
  });

  it('skips malformed collection entries and says so', () => {
    const bad = { ...sample(), collections: [{ id: 'ok', name: 'Fine' }, { nope: 1 }] };
    const r = parseBackup(JSON.stringify(bad));
    expect(r.backup?.collections).toHaveLength(1);
    expect(r.issues.join()).toContain('collection');
  });

  it('tolerates a missing wallpaper list', () => {
    const { wallpaperMeta, ...rest } = sample() as any;
    expect(parseBackup(JSON.stringify(rest)).backup?.wallpaperMeta).toEqual([]);
  });
});

describe('backupFilename', () => {
  it('is sortable and timestamped', () => {
    expect(backupFilename(new Date(2026, 0, 9, 7, 5))).toBe('personal-tv-backup-20260109-0705.json');
  });
});
