import type { ApiError, ApiErrorCode } from '@flatmate/shared';
import { writeCache } from './localDb';
import { enqueue, isQueueable } from './outbox';

export class ApiRequestError extends Error {
  constructor(readonly status: number, readonly code: ApiErrorCode | 'NETWORK', message: string, readonly details?: unknown) {
    super(message);
  }
}

const UNREACHABLE = 'Cannot reach the FlatMate host. Check that it is switched on and you are connected.';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Plain HTTP call with no caching or queueing. The sync engine uses this directly. */
export async function rawRequest<T>(method: Method, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-FlatMate': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiRequestError(0, 'NETWORK', UNREACHABLE);
  }
  const text = await res.text();
  let data: unknown;
  try { data = text ? (JSON.parse(text) as unknown) : undefined; } catch { data = undefined; }
  // A proxy in front of a stopped host answers 502/503/504, or 500 with no FlatMate error body.
  // That means the host is unreachable, not that it rejected the request.
  if (!res.ok && res.status >= 500 && ([502, 503, 504].includes(res.status) || !(data as ApiError | undefined)?.error)) {
    throw new ApiRequestError(0, 'NETWORK', UNREACHABLE);
  }
  if (!res.ok) {
    const err = (data as ApiError | undefined)?.error;
    if (res.status === 401 && path !== '/auth/login') onUnauthorized?.();
    throw new ApiRequestError(res.status, err?.code ?? 'INTERNAL', err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return data as T;
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn; }

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const data = await rawRequest<T>(method, path, body);
  if (method === 'GET') void writeCache(path, data);
  return data;
}

export type SubmitResult<T> = { queued: false; data: T } | { queued: true };

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T>(p: string, b: unknown) => request<T>('PUT', p, b),
  patch: <T>(p: string, b: unknown) => request<T>('PATCH', p, b),
  del: <T>(p: string) => request<T>('DELETE', p),
  /**
   * Create that still works offline. If the host cannot be reached, the write is saved on this
   * device and sent later. Only for creates the server dedupes by idempotencyKey.
   */
  submit: async <T>(path: string, body: { idempotencyKey: string; [field: string]: unknown }, label: string): Promise<SubmitResult<T>> => {
    if (!isQueueable('POST', path)) throw new Error(`${path} cannot be queued offline`);
    try {
      return { queued: false, data: await rawRequest<T>('POST', path, body) };
    } catch (e) {
      if (!(e instanceof ApiRequestError) || e.code !== 'NETWORK') throw e;
      await enqueue({ method: 'POST', path, body, label });
      return { queued: true };
    }
  },
};

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong';
}
