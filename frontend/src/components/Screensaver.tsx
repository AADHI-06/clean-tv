import { useEffect, useState } from 'react';
import { AppConfig } from '../types';
import { Clock } from './Clock';
import { WallpaperBackground } from './WallpaperBackground';
import styles from './Screensaver.module.css';

interface Props {
  config: AppConfig;
  url: string | null;
  onDismiss: () => void;
}

/**
 * Ambient display: wallpaper, clock, nothing else. The clock drifts slowly
 * between anchor positions so a plasma/OLED panel is not asked to hold a
 * static bright element for hours.
 */
export function Screensaver({ config, url, onDismiss }: Props) {
  const [slot, setSlot] = useState(0);

  useEffect(() => {
    const t = window.setInterval(() => setSlot((s) => (s + 1) % 4), 3 * 60_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    // Any remote or pointer activity leaves the screensaver. The press that
    // wakes the screen is consumed here (capture phase, before the focus
    // provider's own listener), so it does not also act on the dashboard —
    // Back used to raise a stray notice, and OK could select a control the
    // viewer could not see.
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      onDismiss();
    };
    const onPointer = () => onDismiss();
    const pointerEvents: (keyof WindowEventMap)[] = ['pointerdown', 'wheel'];
    window.addEventListener('keydown', onKey, { capture: true });
    pointerEvents.forEach((e) => window.addEventListener(e, onPointer, { passive: true }));
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      pointerEvents.forEach((e) => window.removeEventListener(e, onPointer));
    };
  }, [onDismiss]);

  const positions = [
    { top: '12%', left: '8%', textAlign: 'left' as const },
    { top: '12%', right: '8%', textAlign: 'right' as const },
    { bottom: '14%', right: '8%', textAlign: 'right' as const },
    { bottom: '14%', left: '8%', textAlign: 'left' as const },
  ];

  return (
    <div className={styles.root} role="img" aria-label="Screensaver">
      <WallpaperBackground
        url={url}
        fit={config.wallpaper.fit}
        transition={config.wallpaper.transition}
        dim={config.screensaver.dimOpacity}
      />
      <div className={styles.clock} style={positions[slot]}>
        <Clock
          format={config.clock.format}
          showDate={config.clock.showDate}
          fontScale={config.clock.fontScale}
          size="large"
          align={positions[slot].textAlign}
        />
      </div>
      <div className={styles.hint}>Press any button to return</div>
    </div>
  );
}
