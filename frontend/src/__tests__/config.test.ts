import { describe, expect, it } from 'vitest';
import { CONFIG_STORAGE_KEY, defaultConfig, loadConfig, normaliseConfig, saveConfig } from '../services/config';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  } as Storage;
}

describe('configuration defaults', () => {
  it('matches the specified defaults', () => {
    const c = defaultConfig();
    expect(c.wallpaper.intervalMinutes).toBe(5);
    expect(c.wallpaper.mode).toBe('sequential');
    expect(c.wallpaper.transition).toBe('fade');
    expect(c.screensaver.enabled).toBe(true);
    expect(c.screensaver.timeoutMinutes).toBe(5);
    expect(c.startup).toBe('dashboard');
    expect(c.theme).toBe('dark');
    expect(c.weather.enabled).toBe(false);
  });

  it('ships HDMI 1 as TV and HDMI 2 as CCTV', () => {
    const s = defaultConfig().shortcuts;
    expect(s.find((x) => x.id === 'hdmi-1')).toMatchObject({ hdmiPort: 1, label: expect.stringContaining('TV') });
    expect(s.find((x) => x.id === 'hdmi-2')).toMatchObject({ hdmiPort: 2, label: expect.stringContaining('CCTV') });
  });
});

describe('normaliseConfig', () => {
  it('returns defaults for rubbish input without throwing', () => {
    for (const input of [null, 42, 'nonsense', [], undefined]) {
      expect(() => normaliseConfig(input)).not.toThrow();
      expect(normaliseConfig(input).config.wallpaper.intervalMinutes).toBe(5);
    }
  });

  it('clamps out-of-range numbers and reports the change', () => {
    const { config, issues } = normaliseConfig({ wallpaper: { intervalMinutes: 99999 } });
    expect(config.wallpaper.intervalMinutes).toBe(720);
    expect(issues.join()).toContain('intervalMinutes');
  });

  it('keeps valid values', () => {
    const { config } = normaliseConfig({ clock: { format: '24h', fontScale: 1.5 }, startup: 'screensaver' });
    expect(config.clock.format).toBe('24h');
    expect(config.clock.fontScale).toBe(1.5);
    expect(config.startup).toBe('screensaver');
  });

  it('refuses to enable weather without coordinates', () => {
    const { config, issues } = normaliseConfig({ weather: { enabled: true } });
    expect(config.weather.enabled).toBe(false);
    expect(issues.join()).toContain('weather');
  });

  it('accepts weather when coordinates are present', () => {
    const { config } = normaliseConfig({ weather: { enabled: true, latitude: 12.97, longitude: 77.59 } });
    expect(config.weather.enabled).toBe(true);
  });

  it('drops malformed shortcuts but keeps good ones', () => {
    const { config } = normaliseConfig({
      shortcuts: [
        { id: 'netflix', kind: 'app', appId: 'netflix', label: 'Netflix' },
        { id: 'broken', kind: 'app' },
        { id: 'hdmi-1', kind: 'hdmi', hdmiPort: 1, label: 'TV' },
        { id: 'netflix', kind: 'app', appId: 'netflix', label: 'Duplicate' },
      ],
    });
    expect(config.shortcuts.map((s) => s.id)).toEqual(['netflix', 'hdmi-1']);
  });

  it('restores defaults when every shortcut is unusable', () => {
    const { config } = normaliseConfig({ shortcuts: [{ nope: true }] });
    expect(config.shortcuts.length).toBe(8);
  });

  it('notes a newer config version rather than failing', () => {
    const { issues } = normaliseConfig({ version: 99 });
    expect(issues.join()).toContain('newer');
  });
});

describe('persistence', () => {
  it('round-trips through storage', () => {
    const s = memoryStorage();
    const c = defaultConfig();
    c.clock.format = '24h';
    expect(saveConfig(c, s)).toBe(true);
    expect(loadConfig(s).config.clock.format).toBe('24h');
  });

  it('falls back to defaults when stored JSON is corrupt', () => {
    const s = memoryStorage();
    s.setItem(CONFIG_STORAGE_KEY, '{not json');
    const { config, issues } = loadConfig(s);
    expect(config.clock.format).toBe('12h');
    expect(issues.length).toBe(1);
  });

  it('survives a storage backend that throws', () => {
    const throwing = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    } as unknown as Storage;
    expect(loadConfig(throwing).config.theme).toBe('dark');
    expect(saveConfig(defaultConfig(), throwing)).toBe(false);
  });
});
