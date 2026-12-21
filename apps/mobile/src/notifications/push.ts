import { deleteToken, getInitialNotification, getMessaging, getToken, onNotificationOpenedApp, onTokenRefresh, type RemoteMessage } from '@react-native-firebase/messaging';
import i18n from '../localization/i18n';
import { apiFor } from '../services/client';
import { prefs } from '../storage/prefs';
import type { PushStatusDto } from '../types/api';

/**
 * Device alerts through Firebase (Android, and iPhone through APNs). A build without the Firebase
 * files has no Firebase app, so every call here can throw: alerts are then simply unavailable and
 * the notification list in the app works as usual.
 */
export class PushUnavailable extends Error {}

const subscribe = (host: string, address: string, showDetails: boolean) =>
  apiFor(host).put<PushStatusDto>('/push', { kind: 'FCM', address, locale: i18n.language, showDetails });

/** Called only from the Settings switch, after the phone's permission was given. */
export async function turnOnPush(host: string, showDetails: boolean): Promise<PushStatusDto> {
  let token: string;
  try { token = await getToken(getMessaging()); } catch { throw new PushUnavailable(); }
  const status = await subscribe(host, token, showDetails);
  prefs.setPush(true); prefs.setAlertDetails(showDetails);
  return status;
}

/** Ends alerts on the phone itself, so signing out works even when the host cannot be reached. */
export async function dropPushToken(): Promise<void> {
  if (!prefs.push()) return;
  prefs.setPush(false); prefs.setAlertDetails(false);
  try { await deleteToken(getMessaging()); } catch { /* no Firebase in this build, or offline */ }
}

const PAYMENT = /^\/payments\?payment=([0-9a-f-]{36})$/;
export const paymentIn = (m: Pick<RemoteMessage, 'data'> | null): string | null => PAYMENT.exec(String(m?.data?.path ?? ''))?.[1] ?? null;

/** Keeps the address current and opens the payment an alert was about. Returns a stop function. */
export function startPush(host: string, open: (paymentId: string) => void): () => void {
  try {
    const m = getMessaging();
    const go = (msg: RemoteMessage | null) => { const id = paymentIn(msg); if (id) open(id); };
    const stops = [
      onTokenRefresh(m, (token) => { if (prefs.push()) subscribe(host, token, prefs.alertDetails()).catch(() => undefined); }),
      onNotificationOpenedApp(m, go),
    ];
    getInitialNotification(m).then(go).catch(() => undefined);
    return () => stops.forEach((s) => s());
  } catch { return () => undefined; }
}
