import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';
import { useApp } from '../context/AppContext';

// Loads one path, or several: { appts: '/appointments', reps: '/reports/mine' }.
// Loads again each time the screen is opened and when something new arrived.
export function useApi(paths) {
  const { liveTick } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const key = JSON.stringify(paths);
  const last = useRef(0);

  const reload = useCallback(async () => {
    const want = JSON.parse(key);
    last.current += 1;
    const mine = last.current;
    try {
      let out;
      if (typeof want === 'string') out = await api(want);
      else {
        const names = Object.keys(want);
        const all = await Promise.all(names.map((n) => api(want[n])));
        out = Object.fromEntries(names.map((n, i) => [n, all[i]]));
      }
      if (mine === last.current) { setData(out); setError(null); }
    } catch (e) {
      if (mine === last.current) setError(e);
    }
  }, [key]);

  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  useEffect(() => { if (liveTick) reload(); }, [liveTick, reload]);

  const pull = useCallback(async () => { setRefreshing(true); await reload(); setRefreshing(false); }, [reload]);
  return { data, error, reload, refreshing, pull };
}
