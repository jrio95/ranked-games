import type { DailyResponseDto } from '@ranked/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useToken } from './account';
import { api } from './api';

export interface Daily {
  /** Last answer from the server, kept while a refresh runs. */
  readonly daily: DailyResponseDto | null;
  readonly loading: boolean;
  readonly error: unknown;
  readonly reload: () => void;
}

/**
 * Today's challenge for the signed-in player. Refreshes when the screen
 * comes back into view, when the app returns to the foreground and right
 * after the daily reset.
 */
export function useDaily(): Daily {
  const token = useToken();
  const [daily, setDaily] = useState<DailyResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const latest = useRef(0);

  const reload = useCallback(() => {
    if (token === null) return;
    const call = ++latest.current;
    setLoading(true);
    api.daily(token).then(
      (body) => {
        if (call !== latest.current) return;
        setDaily(body);
        setError(null);
        setLoading(false);
      },
      (failure: unknown) => {
        if (call !== latest.current) return;
        setError(failure);
        setLoading(false);
      },
    );
  }, [token]);

  useFocusEffect(reload);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload();
    });
    return () => subscription.remove();
  }, [reload]);

  const resetsAt = daily?.resetsAt;
  useEffect(() => {
    if (resetsAt === undefined) return;
    // A second late, so the server is surely on the new day.
    const wait = Math.max(1000, Date.parse(resetsAt) - Date.now() + 1000);
    const timer = setTimeout(reload, wait);
    return () => clearTimeout(timer);
  }, [resetsAt, reload]);

  return { daily, loading, error, reload };
}
