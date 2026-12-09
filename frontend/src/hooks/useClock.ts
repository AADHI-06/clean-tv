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

/** The time split for display: digits, and AM/PM shown smaller beside them (12-hour only). */
export function timeParts(d: Date, format: '12h' | '24h'): { digits: string; period: 'AM' | 'PM' | null } {
  const h24 = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  if (format === '24h') return { digits: `${String(h24).padStart(2, '0')}:${m}`, period: null };
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return { digits: `${h}:${m}`, period: h24 < 12 ? 'AM' : 'PM' };
}

export function formatTime(d: Date, format: '12h' | '24h'): string {
  const { digits, period } = timeParts(d, format);
  return period ? `${digits} ${period}` : digits;
}

/** Weekday and "22 October" (day before month), in the viewer's language. */
export function dateParts(d: Date): { weekday: string; dayMonth: string } {
  return {
    weekday: d.toLocaleDateString(undefined, { weekday: 'long' }),
    dayMonth: `${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'long' })}`,
  };
}

export function greetingFor(d: Date, name: string | null): string {
  const h = d.getHours();
  const base = h < 5 ? 'Good Night' : h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : h < 22 ? 'Good Evening' : 'Good Night';
  return name ? `${base}, ${name}` : base;
}
