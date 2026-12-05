import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, NETWORK } from '../services/api';
import { apiFor } from '../services/client';
import { useAppSelector } from '../store';

/** Current host's API client. Only used under the signed-in tabs, where a host is always set. */
export function useClient() {
  const hostUrl = useAppSelector((s) => s.auth.hostUrl);
  if (!hostUrl) throw new Error('No host configured');
  return apiFor(hostUrl);
}

export function errorKey(e: unknown): string {
  return e instanceof ApiError ? (e.code === NETWORK ? 'host.unreachable' : e.message) : 'errors.unknown';
}

/** GET with loading / error / reload. Ignores responses for a path that is no longer current. */
export function useApi<T>(path: string | null) {
  const api = useClient();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const current = useRef(path);
  const load = useCallback(async () => {
    if (!path) return;
    current.current = path;
    setLoading(true);
    try {
      const d = await api.get<T>(path);
      if (current.current === path) { setData(d); setError(null); }
    } catch (e) {
      if (current.current === path) setError(errorKey(e));
    } finally {
      if (current.current === path) setLoading(false);
    }
  }, [api, path]);
  useEffect(() => { load().catch(() => undefined); }, [load]);
  return { data, error, loading, reload: load };
}
