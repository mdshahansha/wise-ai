import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, NETWORK } from '../services/api';
import { cachedGet } from '../offline/syncEngine';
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

/**
 * GET with loading / error / reload. Falls back to the saved copy when the host is unreachable
 * (savedAt is then set), and refetches when sync reports new data. Ignores responses for a path
 * that is no longer current.
 */
export function useApi<T>(path: string | null) {
  const revision = useAppSelector((s) => s.sync.revision);
  const [data, setData] = useState<T | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const current = useRef(path);
  const load = useCallback(async () => {
    if (!path) return;
    current.current = path;
    setLoading(true);
    try {
      const r = await cachedGet<T>(path);
      if (current.current === path) { setData(r.data); setSavedAt(r.savedAt); setError(null); }
    } catch (e) {
      if (current.current === path) setError(errorKey(e));
    } finally {
      if (current.current === path) setLoading(false);
    }
  }, [path]);
  // revision changes when sync reports new data: refetch.
  useEffect(() => { load().catch(() => undefined); }, [load, revision]);
  return { data, error, loading, savedAt, reload: load };
}
