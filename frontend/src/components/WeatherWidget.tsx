import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, Moon, Sun, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchWeather, readCache, WeatherReading, WeatherState, writeCache } from '../services/weather';
import { WeatherConfig } from '../types';
import styles from './WeatherWidget.module.css';

function iconFor(code: number, isDay: boolean) {
  if (code <= 1) return isDay ? Sun : Moon;
  if (code <= 3) return Cloud;
  if (code === 45 || code === 48) return CloudFog;
  if (code >= 51 && code <= 57) return CloudDrizzle;
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return CloudRain;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return CloudSnow;
  if (code >= 95) return CloudLightning;
  return Cloud;
}

/**
 * Optional. Hidden entirely when disabled or unconfigured; a failure shows
 * the last cached reading with its age, never an invented value.
 */
export function WeatherWidget({ config }: { config: WeatherConfig }) {
  const [state, setState] = useState<WeatherState>({ status: 'disabled' });
  const mounted = useRef(true);

  // Set on every mount, not only at construction: React StrictMode (used in
  // main.tsx) mounts, unmounts and remounts in development, and a flag that
  // stayed false after that first unmount silently discarded every reading.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!config.enabled) {
      setState({ status: 'disabled' });
      return;
    }
    if (config.latitude === null || config.longitude === null) {
      setState({ status: 'unconfigured' });
      return;
    }
    let timer: number | undefined;
    const run = async () => {
      const cached = readCache();
      if (mounted.current) setState({ status: 'loading', cached });
      const res = await fetchWeather(config);
      if (!mounted.current) return;
      if (res.ok) {
        writeCache(res.reading);
        setState({ status: 'ok', reading: res.reading });
      } else {
        setState({ status: 'error', message: res.message, cached });
      }
    };
    void run();
    timer = window.setInterval(run, Math.max(5, config.refreshMinutes) * 60_000);
    return () => window.clearInterval(timer);
  }, [config]);

  if (state.status === 'disabled' || state.status === 'unconfigured') return null;

  const reading: WeatherReading | null =
    state.status === 'ok' ? state.reading : state.status === 'loading' ? state.cached : state.cached;

  if (!reading) {
    return (
      <div className={styles.root}>
        <span className={styles.stale}>
          {state.status === 'loading' ? 'Loading weather…' : 'Weather unavailable'}
        </span>
      </div>
    );
  }

  const Icon = state.status === 'error' ? WifiOff : iconFor(reading.conditionCode, reading.isDay);
  const ageMinutes = Math.round((Date.now() - reading.fetchedAt) / 60000);
  const stale = state.status === 'error' || ageMinutes > Math.max(60, config.refreshMinutes * 2);

  return (
    <div className={styles.root}>
      <Icon className={styles.icon} size="100%" strokeWidth={1.4} />
      <div>
        <div className={styles.temp}>
          {reading.temperature}
          {reading.unit} · {reading.conditionText}
        </div>
        <div className={styles.place}>
          {reading.locationName ?? 'Current location'}
          {stale && <span className={styles.stale}> · last updated {ageMinutes} min ago</span>}
        </div>
      </div>
    </div>
  );
}
