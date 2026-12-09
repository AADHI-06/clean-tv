import { AppConfig, AppShortcutConfig, Collection } from '../types';

export const CONFIG_VERSION = 1;
export const CONFIG_STORAGE_KEY = 'personal-tv:config:v1';

export const DEFAULT_SHORTCUTS: AppShortcutConfig[] = [
  { id: 'youtube', label: 'YouTube', kind: 'app', appId: 'youtube', enabled: true },
  { id: 'disney-hotstar', label: 'Disney+ Hotstar', kind: 'app', appId: 'disney-hotstar', enabled: true },
  { id: 'netflix', label: 'Netflix', kind: 'app', appId: 'netflix', enabled: true },
  { id: 'prime-video', label: 'Prime Video', kind: 'app', appId: 'prime-video', enabled: true },
  { id: 'play-store', label: 'Play Store', kind: 'app', appId: 'play-store', enabled: true },
  { id: 'settings', label: 'Settings', kind: 'settings', enabled: true },
  { id: 'hdmi-1', label: 'TV – HDMI 1', kind: 'hdmi', hdmiPort: 1, enabled: true },
  { id: 'hdmi-2', label: 'CCTV – HDMI 2', kind: 'hdmi', hdmiPort: 2, enabled: true },
];

export const BUILT_IN_COLLECTIONS: Collection[] = [
  { id: 'nature', name: 'Nature', builtIn: true },
  { id: 'space', name: 'Space', builtIn: true },
  { id: 'architecture', name: 'Architecture', builtIn: true },
  { id: 'abstract', name: 'Abstract', builtIn: true },
  { id: 'personal', name: 'Personal', builtIn: true },
];

export function defaultConfig(): AppConfig {
  return {
    version: CONFIG_VERSION,
    wallpaper: {
      intervalMinutes: 5,
      mode: 'sequential',
      transition: 'fade',
      fit: 'fill',
      activeCollectionId: null,
      lastWallpaperId: null,
      paused: false,
    },
    clock: { format: '12h', showDate: true, position: 'top-right', fontScale: 1 },
    weather: {
      enabled: false,
      locationName: null,
      latitude: null,
      longitude: null,
      units: 'metric',
      refreshMinutes: 30,
    },
    screensaver: { enabled: true, timeoutMinutes: 5, dimOpacity: 0.35 },
    theme: 'dark',
    startup: 'dashboard',
    shortcuts: DEFAULT_SHORTCUTS.map((s) => ({ ...s })),
    greetingName: null,
    showMockBanner: true,
  };
}

type Issue = string;

function num(v: unknown, lo: number, hi: number, fallback: number, label: string, issues: Issue[]): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    if (v !== undefined) issues.push(`${label}: not a number, using ${fallback}`);
    return fallback;
  }
  if (v < lo || v > hi) {
    issues.push(`${label}: ${v} out of range ${lo}..${hi}, clamped`);
    return Math.min(hi, Math.max(lo, v));
  }
  return v;
}

/** A whole number in range. The schema says integer, so 1.5 is rounded rather than passed on. */
function int(v: unknown, lo: number, hi: number, fallback: number, label: string, issues: Issue[]): number {
  const n = num(v, lo, hi, fallback, label, issues);
  if (Number.isInteger(n)) return n;
  const rounded = Math.min(hi, Math.max(lo, Math.round(n)));
  issues.push(`${label}: ${n} is not a whole number, using ${rounded}`);
  return rounded;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T, label: string, issues: Issue[]): T {
  if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T;
  if (v !== undefined) issues.push(`${label}: "${String(v)}" not recognised, using "${fallback}"`);
  return fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function nullableString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() !== '' ? v : null;
}

/**
 * Merges unknown input over the defaults. Never throws: a corrupted or
 * partial file degrades to defaults field by field, and every substitution
 * is reported so the UI can tell the user what was dropped.
 */
export function normaliseConfig(input: unknown): { config: AppConfig; issues: Issue[] } {
  const issues: Issue[] = [];
  const d = defaultConfig();
  if (input === null || typeof input !== 'object') {
    if (input !== undefined) issues.push('Configuration was not an object; defaults restored.');
    return { config: d, issues };
  }
  const raw = input as Record<string, any>;
  if (typeof raw.version === 'number' && raw.version > CONFIG_VERSION) {
    issues.push(
      `Configuration version ${raw.version} is newer than this build (${CONFIG_VERSION}). Unknown fields ignored.`,
    );
  }

  const w = raw.wallpaper ?? {};
  const c = raw.clock ?? {};
  const we = raw.weather ?? {};
  const s = raw.screensaver ?? {};

  const config: AppConfig = {
    version: CONFIG_VERSION,
    wallpaper: {
      intervalMinutes: num(w.intervalMinutes, 1, 720, d.wallpaper.intervalMinutes, 'wallpaper.intervalMinutes', issues),
      mode: oneOf(w.mode, ['sequential', 'shuffle'] as const, d.wallpaper.mode, 'wallpaper.mode', issues),
      transition: oneOf(w.transition, ['fade', 'none'] as const, d.wallpaper.transition, 'wallpaper.transition', issues),
      fit: oneOf(w.fit, ['fill', 'fit'] as const, d.wallpaper.fit, 'wallpaper.fit', issues),
      activeCollectionId: nullableString(w.activeCollectionId),
      lastWallpaperId: nullableString(w.lastWallpaperId),
      paused: bool(w.paused, d.wallpaper.paused),
    },
    clock: {
      format: oneOf(c.format, ['12h', '24h'] as const, d.clock.format, 'clock.format', issues),
      showDate: bool(c.showDate, d.clock.showDate),
      position: oneOf(c.position, ['top-right', 'top-left', 'center'] as const, d.clock.position, 'clock.position', issues),
      fontScale: num(c.fontScale, 0.6, 2, d.clock.fontScale, 'clock.fontScale', issues),
    },
    weather: {
      enabled: bool(we.enabled, d.weather.enabled),
      locationName: nullableString(we.locationName),
      latitude: typeof we.latitude === 'number' ? num(we.latitude, -90, 90, 0, 'weather.latitude', issues) : null,
      longitude: typeof we.longitude === 'number' ? num(we.longitude, -180, 180, 0, 'weather.longitude', issues) : null,
      units: oneOf(we.units, ['metric', 'imperial'] as const, d.weather.units, 'weather.units', issues),
      refreshMinutes: num(we.refreshMinutes, 5, 720, d.weather.refreshMinutes, 'weather.refreshMinutes', issues),
    },
    screensaver: {
      enabled: bool(s.enabled, d.screensaver.enabled),
      timeoutMinutes: num(s.timeoutMinutes, 1, 240, d.screensaver.timeoutMinutes, 'screensaver.timeoutMinutes', issues),
      dimOpacity: num(s.dimOpacity, 0, 0.8, d.screensaver.dimOpacity, 'screensaver.dimOpacity', issues),
    },
    theme: 'dark',
    startup: oneOf(raw.startup, ['dashboard', 'screensaver'] as const, d.startup, 'startup', issues),
    shortcuts: normaliseShortcuts(raw.shortcuts, issues),
    greetingName: nullableString(raw.greetingName),
    showMockBanner: bool(raw.showMockBanner, d.showMockBanner),
  };

  // Weather cannot be on without coordinates: an enabled-but-unconfigured
  // widget would have nothing truthful to display.
  if (config.weather.enabled && (config.weather.latitude === null || config.weather.longitude === null)) {
    config.weather.enabled = false;
    issues.push('weather: enabled without coordinates, disabled.');
  }

  return { config, issues };
}

function normaliseShortcuts(v: unknown, issues: Issue[]): AppShortcutConfig[] {
  if (!Array.isArray(v)) return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  const out: AppShortcutConfig[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, any>;
    const id = typeof r.id === 'string' ? r.id : null;
    if (!id || seen.has(id)) continue;
    const kind = oneOf(r.kind, ['app', 'hdmi', 'settings'] as const, 'app', `shortcut ${id}.kind`, issues);
    if (kind === 'hdmi' && typeof r.hdmiPort !== 'number') continue;
    if (kind === 'app' && typeof r.appId !== 'string') continue;
    seen.add(id);
    out.push({
      id,
      label: typeof r.label === 'string' && r.label.trim() ? r.label : id,
      kind,
      appId: kind === 'app' ? r.appId : undefined,
      hdmiPort: kind === 'hdmi' ? int(r.hdmiPort, 1, 8, 1, `shortcut ${id}.hdmiPort`, issues) : undefined,
      enabled: bool(r.enabled, true),
    });
  }
  if (out.length === 0) {
    issues.push('shortcuts: none usable, defaults restored.');
    return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  }
  return out;
}

/** Reads config from localStorage. Corruption falls back to defaults. */
export function loadConfig(storage: Storage = localStorage): { config: AppConfig; issues: Issue[] } {
  let raw: string | null = null;
  try {
    raw = storage.getItem(CONFIG_STORAGE_KEY);
  } catch {
    return { config: defaultConfig(), issues: ['Local storage unavailable; running with defaults.'] };
  }
  if (!raw) return { config: defaultConfig(), issues: [] };
  try {
    return normaliseConfig(JSON.parse(raw));
  } catch {
    return { config: defaultConfig(), issues: ['Stored configuration was unreadable; defaults restored.'] };
  }
}

export function saveConfig(config: AppConfig, storage: Storage = localStorage): boolean {
  try {
    storage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}
