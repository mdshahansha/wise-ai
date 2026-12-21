import type { PushStatusDto } from '@flatmate/shared';
import { api } from './api';

export type PushSupport = 'ok' | 'needs-https' | 'needs-install' | 'unsupported';

/** Whether this browser can show alerts while FlatMate is closed. */
export function pushSupport(): PushSupport {
  if (!window.isSecureContext) return 'needs-https';
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok';
  // iPhone and iPad only offer alerts to apps added to the Home Screen.
  return /iPhone|iPad/.test(navigator.userAgent) ? 'needs-install' : 'unsupported';
}

const toKey = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const registration = () => navigator.serviceWorker.getRegistration();

/** Called from the Settings switch only: this is what makes the browser ask for permission. */
export async function turnOnPush(webKey: string, showDetails: boolean): Promise<PushStatusDto> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Alerts are blocked for FlatMate. Allow notifications for this site in your browser settings.');
  const reg = await registration();
  if (!reg) throw new Error('The app is still getting ready. Reload FlatMate and try again.');
  const wanted = toKey(webKey);
  let sub = await reg.pushManager.getSubscription();
  const current = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
  // A subscription made for an earlier host key no longer works.
  if (sub && (!current || current.length !== wanted.length || current.some((b, i) => b !== wanted[i]))) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
  const j = sub.toJSON();
  return api.put<PushStatusDto>('/push', { kind: 'WEB', address: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, locale: 'en', showDetails });
}

/** Ends alerts on this device itself, so it works even when the host cannot be reached. */
export async function dropPushSubscription(): Promise<void> {
  try { if ('serviceWorker' in navigator) await (await (await registration())?.pushManager?.getSubscription())?.unsubscribe(); } catch { /* nothing to drop */ }
}

/** The service worker asks an open window to show the page an alert is about. */
export function onAlertOpened(go: (path: string) => void): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ type?: string; path?: string }>) => {
    if (e.data?.type === 'flatmate:open' && e.data.path?.startsWith('/')) go(e.data.path);
  });
}
