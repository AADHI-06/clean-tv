import { useEffect, useState } from 'react';

/**
 * Ticks on a timer aligned to the next second boundary, so the displayed
 * minute never lags. No re-mount or page refresh is involved.
 */
export function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    const schedule = () => {
      const delay = 1000 - (Date.now() % 1000);
      timer = window.setTimeout(() => {
        setNow(new Date());
        schedule();
      }, delay);
    };
    schedule();
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(new Date());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return now;
}

export function formatTime(d: Date, format: '12h' | '24h'): string {
  const h24 = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  if (format === '24h') return `${String(h24).padStart(2, '0')}:${m}`;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h).padStart(2, '0')}:${m} ${h24 < 12 ? 'AM' : 'PM'}`;
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

export function greetingFor(d: Date, name: string | null): string {
  const h = d.getHours();
  const base = h < 5 ? 'Good Night' : h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : h < 22 ? 'Good Evening' : 'Good Night';
  return name ? `${base}, ${name}` : base;
}
