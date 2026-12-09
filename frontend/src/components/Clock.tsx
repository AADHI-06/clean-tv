import { CSSProperties } from 'react';
import { dateParts, timeParts, useClock } from '../hooks/useClock';
import { ClockFormat } from '../types';
import styles from './Clock.module.css';

interface Props {
  format: ClockFormat;
  showDate: boolean;
  fontScale: number;
  align?: 'right' | 'left' | 'center';
  size?: 'normal' | 'large';
  /** Shown small and spaced above the time, e.g. "Good Evening". */
  greeting?: string | null;
}

/**
 * Greeting over the time; AM/PM small beside the digits; a thin divider;
 * then the weekday and "22 October". Sits on a frosted-glass panel so it
 * stays readable over any wallpaper.
 */
export function Clock({ format, showDate, fontScale, align = 'right', size = 'normal', greeting = null }: Props) {
  const now = useClock();
  const { digits, period } = timeParts(now, format);
  const { weekday, dayMonth } = dateParts(now);
  const scale = fontScale * (size === 'large' ? 1.45 : 1);

  return (
    <div className={styles.root} data-align={align} style={{ '--s': scale } as CSSProperties}>
      {greeting && <h1 className={styles.greeting}>{greeting}</h1>}
      <div className={styles.row}>
        <time className={styles.time} dateTime={now.toISOString()}>
          <span className={styles.digits}>{digits}</span>
          {period && <span className={styles.period}>{period}</span>}
        </time>
        {showDate && (
          <>
            <span className={styles.divider} aria-hidden="true" />
            <div className={styles.date}>
              <span>{weekday}</span>
              <span>{dayMonth}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
