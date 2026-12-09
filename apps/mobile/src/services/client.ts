import { createApi } from './api';

/** One API client for the configured host. Rebuilt when the host URL changes. */
let current: { url: string; api: ReturnType<typeof createApi> } | null = null;

export function apiFor(url: string) {
  if (!current || current.url !== url) current = { url, api: createApi(url) };
  return current.api;
}

/** Normalise what the user typed: add https:// when no scheme, drop trailing slashes. */
export function normaliseHostUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (!/^https?:\/\/[^\s/]+(:\d+)?(\/.*)?$/i.test(withScheme)) return null;
  return withScheme.replace(/\/+$/, '');
}
