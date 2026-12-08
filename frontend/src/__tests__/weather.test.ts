import { describe, expect, it, vi } from 'vitest';
import { describeCode, fetchWeather, readCache, writeCache } from '../services/weather';
import { defaultConfig } from '../services/config';

const cfg = () => ({ ...defaultConfig().weather, enabled: true, latitude: 12.97, longitude: 77.59, locationName: 'Bengaluru' });

const okResponse = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('fetchWeather', () => {
  it('returns a reading on success', async () => {
    const f = vi.fn(async () => okResponse({ current: { temperature_2m: 27.4, weather_code: 2, is_day: 1 } }));
    const r = await fetchWeather(cfg(), f as unknown as typeof fetch);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.reading.temperature).toBe(27);
      expect(r.reading.conditionText).toBe('Partly cloudy');
      expect(r.reading.unit).toBe('°C');
    }
  });

  it('reports a failure instead of inventing a temperature', async () => {
    const f = vi.fn(async () => ({ ok: false, status: 503 }) as unknown as Response);
    const r = await fetchWeather(cfg(), f as unknown as typeof fetch);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('503');
  });

  it('handles a network error softly', async () => {
    const f = vi.fn(async () => {
      throw new Error('offline');
    });
    const r = await fetchWeather(cfg(), f as unknown as typeof fetch);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('unreachable');
  });

  it('rejects a malformed response body', async () => {
    const f = vi.fn(async () => okResponse({ current: {} }));
    const r = await fetchWeather(cfg(), f as unknown as typeof fetch);
    expect(r.ok).toBe(false);
  });

  it('refuses to call out when disabled or unconfigured', async () => {
    const f = vi.fn();
    expect((await fetchWeather({ ...cfg(), enabled: false }, f as unknown as typeof fetch)).ok).toBe(false);
    expect((await fetchWeather({ ...cfg(), latitude: null }, f as unknown as typeof fetch)).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it('asks for Fahrenheit when configured for imperial', async () => {
    const f = vi.fn(async () => okResponse({ current: { temperature_2m: 70, weather_code: 0, is_day: 1 } }));
    await fetchWeather({ ...cfg(), units: 'imperial' }, f as unknown as typeof fetch);
    expect(String((f.mock.calls as unknown as unknown[][])[0][0])).toContain('fahrenheit');
  });
});

describe('weather cache', () => {
  it('round-trips and rejects junk', () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
    const reading = { temperature: 20, unit: '°C' as const, conditionCode: 0, conditionText: 'Clear', isDay: true, locationName: null, fetchedAt: Date.now() };
    writeCache(reading, s);
    expect(readCache(s)?.temperature).toBe(20);
    m.set('personal-tv:weather-cache:v1', 'garbage');
    expect(readCache(s)).toBeNull();
  });
});

describe('describeCode', () => {
  it('covers the WMO groups it claims to', () => {
    expect(describeCode(0)).toBe('Clear');
    expect(describeCode(48)).toBe('Fog');
    expect(describeCode(65)).toBe('Rain');
    expect(describeCode(73)).toBe('Snow');
    expect(describeCode(99)).toBe('Thunderstorm');
    expect(describeCode(1234)).toBe('Unknown');
  });
});
