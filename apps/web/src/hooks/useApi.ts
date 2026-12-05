import { useCallback, useEffect, useState } from 'react';
import { api, ApiRequestError, errorMessage } from '../services/api';
import { readCache } from '../services/localDb';

export interface ApiState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  /** True when data is the saved copy because the host could not be reached. */
  stale: boolean;
  /** When the shown copy was saved, if it is a saved copy. */
  savedAt: string | null;
  reload: () => void;
}

/**
 * GET with stale-while-revalidate. The saved copy on this device shows at once; the host's
 * fresh copy replaces it when it arrives. Offline, the saved copy stays and is marked stale.
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const [stale, setStale] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (path === null) return;
    let alive = true;
    let fresh = false;
    setLoading(true);
    void readCache<T>(path).then((c) => {
      if (alive && c && !fresh) { setData(c.data); setSavedAt(c.savedAt); }
    });
    api.get<T>(path)
      .then((d) => { if (alive) { fresh = true; setData(d); setError(null); setStale(false); setSavedAt(null); } })
      .catch(async (e: unknown) => {
        if (!alive) return;
        const c = e instanceof ApiRequestError && e.code === 'NETWORK' ? await readCache<T>(path) : undefined;
        if (!alive) return;
        if (c) { setData(c.data); setSavedAt(c.savedAt); setStale(true); setError(null); } else setError(errorMessage(e));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  // Queued writes reaching the host change what lists should show.
  useEffect(() => {
    window.addEventListener('flatmate:synced', reload);
    return () => window.removeEventListener('flatmate:synced', reload);
  }, [reload]);
  return { data, error, loading, stale, savedAt, reload };
}
