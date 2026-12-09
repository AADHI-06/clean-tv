import { CSSProperties } from 'react';
import '@fontsource/barlow-condensed/latin-200.css';
import '@fontsource/barlow-condensed/latin-400.css';
import { formatDateLine, timeParts, useClock } from '../hooks/useClock';
import { ClockFormat } from '../types';
import styles from './Clock.module.css';

interface Props {
  format: ClockFormat;
  showDate: boolean;
  fontScale: number;
  align?: 'right' | 'left' | 'center';
  size?: 'normal' | 'large';
}

/**
 * Tall, thin condensed digits with AM/PM small beside them, and the date
 * ("Wednesday 9th December") underneath. The font ships with the app, so it
 * looks the same offline and on every TV.
 */
export function Clock({ format, showDate, fontScale, align = 'right', size = 'normal' }: Props) {
  const now = useClock();
  const { digits, period } = timeParts(now, format);
  const scale = fontScale * (size === 'large' ? 1.3 : 1);

  return (
    <div className={styles.root} data-align={align} style={{ '--s': scale } as CSSProperties}>
      <time className={styles.time} dateTime={now.toISOString()}>
        <span className={styles.digits}>{digits}</span>
        {period && <span className={styles.period}>{period}</span>}
      </time>
      {showDate && <div className={styles.date}>{formatDateLine(now)}</div>}
    </div>
  );
}
