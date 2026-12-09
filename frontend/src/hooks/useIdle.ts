import { useEffect, useRef, useState } from 'react';

/**
 * Reports inactivity. Only real input counts: pointer events are included
 * for desktop development, but a TV with no input device still idles.
 *
 * `startIdle` begins in the idle state (config `startup: "screensaver"`). It
 * holds until the first real input or `wake()`; a StrictMode effect re-run
 * does not count as input, so it cannot wake the screen by itself.
 */
export function useIdle(
  timeoutMs: number,
  enabled: boolean,
  startIdle = false,
): { idle: boolean; wake: () => void } {
  const [idle, setIdle] = useState(startIdle && enabled);
  const holdStart = useRef(startIdle && enabled);
  const timer = useRef<number | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const reset = useRef(() => {});
  reset.current = () => {
    holdStart.current = false;
    if (timer.current !== null) window.clearTimeout(timer.current);
    setIdle(false);
    if (!enabledRef.current) return;
    timer.current = window.setTimeout(() => setIdle(true), timeoutMs);
  };

  useEffect(() => {
    const handler = () => reset.current();
    const events: (keyof WindowEventMap)[] = ['keydown', 'pointerdown', 'pointermove', 'wheel'];
    events.forEach((e) => window.addEventListener(e, handler, { passive: true }));
    if (!holdStart.current) reset.current();
    return () => {
      events.forEach((e) => window.removeEventListener(e, handler));
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [timeoutMs, enabled]);

  return { idle, wake: () => reset.current() };
}
