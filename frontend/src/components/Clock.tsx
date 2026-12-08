import { formatDate, formatTime, useClock } from '../hooks/useClock';
import { ClockFormat } from '../types';
import styles from './Clock.module.css';

interface Props {
  format: ClockFormat;
  showDate: boolean;
  fontScale: number;
  align?: 'right' | 'left' | 'center';
  size?: 'normal' | 'large';
}

export function Clock({ format, showDate, fontScale, align = 'right', size = 'normal' }: Props) {
  const now = useClock();
  const base = size === 'large' ? 128 : 76;
  return (
    <div className={styles.root} style={{ textAlign: align }}>
      <time
        className={styles.time}
        style={{ fontSize: `calc(${base * fontScale} * var(--u))` }}
        dateTime={now.toISOString()}
      >
        {formatTime(now, format)}
      </time>
      {showDate && (
        <div className={styles.date} style={{ fontSize: `calc(${(size === 'large' ? 34 : 26) * fontScale} * var(--u))` }}>
          {formatDate(now)}
        </div>
      )}
    </div>
  );
}
