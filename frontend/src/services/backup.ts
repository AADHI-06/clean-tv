import { AppConfig, Collection, ConfigBackup, WallpaperMeta } from '../types';
import { CONFIG_VERSION, normaliseConfig } from './config';

export function buildBackup(config: AppConfig, collections: Collection[], wallpaperMeta: WallpaperMeta[]): ConfigBackup {
  return {
    kind: 'personal-tv-backup',
    backupVersion: 1,
    createdAt: new Date().toISOString(),
    config,
    collections,
    wallpaperMeta,
  };
}

export interface ParsedBackup {
  ok: boolean;
  backup?: ConfigBackup;
  issues: string[];
}

/**
 * Validates an imported backup. Rejects anything that is not recognisably a
 * Personal TV backup rather than importing half of it; a partial import over
 * a working configuration is worse than a refusal.
 */
export function parseBackup(input: unknown): ParsedBackup {
  const issues: string[] = [];
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input);
    } catch {
      return { ok: false, issues: ['File is not valid JSON.'] };
    }
  }
  if (!input || typeof input !== 'object') return { ok: false, issues: ['File does not contain a backup object.'] };
  const raw = input as Record<string, any>;
  if (raw.kind !== 'personal-tv-backup') {
    return { ok: false, issues: ['File is not a Personal TV backup (missing marker).'] };
  }
  if (raw.backupVersion !== 1) {
    return { ok: false, issues: [`Backup version ${String(raw.backupVersion)} is not supported by this build.`] };
  }

  const { config, issues: configIssues } = normaliseConfig(raw.config);
  issues.push(...configIssues);

  const collections: Collection[] = Array.isArray(raw.collections)
    ? raw.collections
        .filter((c: any) => c && typeof c.id === 'string' && typeof c.name === 'string')
        .map((c: any) => ({ id: c.id, name: c.name, builtIn: Boolean(c.builtIn) }))
    : [];
  if (Array.isArray(raw.collections) && collections.length !== raw.collections.length) {
    issues.push('Some collection entries were malformed and were skipped.');
  }

  const wallpaperMeta: WallpaperMeta[] = Array.isArray(raw.wallpaperMeta)
    ? raw.wallpaperMeta.filter(
        (m: any) => m && typeof m.id === 'string' && typeof m.collectionId === 'string' && typeof m.name === 'string',
      )
    : [];

  return {
    ok: true,
    issues,
    backup: {
      kind: 'personal-tv-backup',
      backupVersion: 1,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
      config: { ...config, version: CONFIG_VERSION },
      collections,
      wallpaperMeta,
    },
  };
}

export function backupFilename(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `personal-tv-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}

export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
