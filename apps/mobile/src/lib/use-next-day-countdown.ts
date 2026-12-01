import { msUntilNextDay } from '@ranked/games';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Milliseconds until the daily reset (00:00 UTC), ticking on each whole second.
 * On the web it is null until mounted: pages are pre-rendered at build time,
 * so a clock value there would not match the page the browser hydrates.
 */
export function useNextDayCountdown(): number | null {
  const [ms, setMs] = useState<number | null>(() =>
    Platform.OS === 'web' ? null : msUntilNextDay(new Date()),
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const now = new Date();
      setMs(msUntilNextDay(now));
      timer = setTimeout(tick, 1000 - (now.getTime() % 1000));
    };
    tick();
    return () => clearTimeout(timer);
  }, []);

  return ms;
}
