import { WeatherConfig } from '../types';

/**
 * Weather is optional and must never block startup. Open-Meteo is used
 * because it needs no API key; if the deployment has no network, every call
 * fails softly and the cached reading (if any) is shown with its age.
 */

export interface WeatherReading {
  temperature: number;
  unit: '°C' | '°F';
  conditionCode: number;
  conditionText: string;
  isDay: boolean;
  locationName: string | null;
  fetchedAt: number;
}

export type WeatherState =
  | { status: 'disabled' }
  | { status: 'unconfigured' }
  | { status: 'loading'; cached: WeatherReading | null }
  | { status: 'ok'; reading: WeatherReading }
  | { status: 'error'; message: string; cached: WeatherReading | null };

const CACHE_KEY = 'personal-tv:weather-cache:v1';
const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 8000;

export function readCache(storage: Storage = localStorage): WeatherReading | null {
  try {
    const raw = storage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherReading;
    if (typeof parsed?.temperature !== 'number' || typeof parsed?.fetchedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCache(reading: WeatherReading, storage: Storage = localStorage): void {
  try {
    storage.setItem(CACHE_KEY, JSON.stringify(reading));
  } catch {
    /* cache is best effort */
  }
}

export async function fetchWeather(
  cfg: WeatherConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; reading: WeatherReading } | { ok: false; message: string }> {
  if (!cfg.enabled) return { ok: false, message: 'Weather is switched off.' };
  if (cfg.latitude === null || cfg.longitude === null) {
    return { ok: false, message: 'No location configured.' };
  }
  const params = new URLSearchParams({
    latitude: String(cfg.latitude),
    longitude: String(cfg.longitude),
    current: 'temperature_2m,weather_code,is_day',
    temperature_unit: cfg.units === 'imperial' ? 'fahrenheit' : 'celsius',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${ENDPOINT}?${params.toString()}`, { signal: controller.signal });
    if (!res.ok) return { ok: false, message: `Weather service returned ${res.status}.` };
    const body: any = await res.json();
    const cur = body?.current;
    if (!cur || typeof cur.temperature_2m !== 'number') {
      return { ok: false, message: 'Weather response was not in the expected shape.' };
    }
    const code = typeof cur.weather_code === 'number' ? cur.weather_code : -1;
    const reading: WeatherReading = {
      temperature: Math.round(cur.temperature_2m),
      unit: cfg.units === 'imperial' ? '°F' : '°C',
      conditionCode: code,
      conditionText: describeCode(code),
      isDay: cur.is_day !== 0,
      locationName: cfg.locationName,
      fetchedAt: Date.now(),
    };
    return { ok: true, reading };
  } catch (e) {
    const aborted = (e as Error)?.name === 'AbortError';
    return { ok: false, message: aborted ? 'Weather request timed out.' : 'Weather is unreachable.' };
  } finally {
    clearTimeout(timer);
  }
}

/** WMO weather interpretation codes, grouped. */
export function describeCode(code: number): string {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95 && code <= 99) return 'Thunderstorm';
  return 'Unknown';
}
