/**
 * Typed client for the existing FlatMate host (/api/v1, Fastify). Same contract as the web app:
 * session cookie + the `x-flatmate: 1` header on every request (CSRF guard).
 * Phase 2 stores the host URL and session in the Keychain; Phase 1 only defines the client.
 */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export const NETWORK = 'NETWORK';

export function createApi(baseUrl: string) {
  const root = baseUrl.replace(/\/+$/, '') + '/api/v1';
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(root + path, {
        method,
        credentials: 'include',
        headers: { 'x-flatmate': '1', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, NETWORK, 'Host unreachable');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = data?.error;
      // A 5xx with no FlatMate error body comes from a proxy, not the host: treat it as unreachable.
      if (!err && res.status >= 500) throw new ApiError(res.status, NETWORK, 'Host unreachable');
      throw new ApiError(res.status, err?.code ?? 'UNKNOWN', err?.message ?? `HTTP ${res.status}`);
    }
    return data as T;
  }
  return {
    get: <T>(p: string) => request<T>('GET', p),
    post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
    put: <T>(p: string, b: unknown) => request<T>('PUT', p, b),
    del: <T>(p: string) => request<T>('DELETE', p),
    patch: <T>(p: string, b: unknown) => request<T>('PATCH', p, b),
    /** Plain-text GET (CSV export). Same headers and error mapping as JSON calls. */
    getText: async (p: string): Promise<string> => {
      let res: Response;
      try { res = await fetch(root + p, { credentials: 'include', headers: { 'x-flatmate': '1' } }); }
      catch { throw new ApiError(0, NETWORK, 'Host unreachable'); }
      if (!res.ok) {
        const err = (await res.json().catch(() => null))?.error;
        if (!err && res.status >= 500) throw new ApiError(res.status, NETWORK, 'Host unreachable');
        throw new ApiError(res.status, err?.code ?? 'UNKNOWN', err?.message ?? `HTTP ${res.status}`);
      }
      return res.text();
    },
    health: () => request<{ status: string; version: string }>('GET', '/health'),
  };
}
