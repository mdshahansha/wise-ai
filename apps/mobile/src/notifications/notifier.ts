import notifee, { AndroidImportance, AuthorizationStatus } from '@notifee/react-native';
import i18n from '../localization/i18n';
import { localStore } from '../offline/localStore';
import { cachedGet } from '../offline/syncEngine';
import { prefs } from '../storage/prefs';
import type { ExpenseDto, MeDto, NotificationsDto } from '../types/api';
import { currentYearMonth, shiftMonth, todayIso } from '../utils/date';
import { computeReminders, type Reminder } from './reminders';

/**
 * Local reminders (no push server: the host is on a home network). Checked after each sync.
 * Shown once per reminder key; keys are remembered in the device store and wiped on sign-out.
 */
const SEEN_KEY = 'remindersShown';
const CHANNEL = 'reminders';
const MAX_SEEN = 500;

export async function requestReminderPermission(): Promise<boolean> {
  const s = await notifee.requestPermission();
  return s.authorizationStatus >= AuthorizationStatus.AUTHORIZED;
}

async function show(r: Reminder) {
  const channelId = await notifee.createChannel({ id: CHANNEL, name: i18n.t('notify.channel'), importance: AndroidImportance.DEFAULT });
  await notifee.displayNotification({
    id: r.key,
    title: i18n.t(`notify.${r.kind}.title`),
    body: prefs.alertDetails() || r.kind === 'payment' ? i18n.t(`notify.${r.kind}.body`, r.params) : i18n.t('notify.hidden'),
    android: { channelId, pressAction: { id: 'default' } },
  });
}

let checking: Promise<number> | null = null;
/** Fetch (or read saved) expenses for this and last month, then show new reminders. */
export function checkReminders(me: MeDto): Promise<number> {
  checking ??= (async () => {
    if (!prefs.reminders()) return 0;
    const months = [currentYearMonth(), shiftMonth(currentYearMonth(), -1)];
    const get = <T,>(p: string) => cachedGet<T>(p).then((r) => r.data, () => [] as unknown as T);
    const lists = await Promise.all(months.map((m) => get<ExpenseDto[]>(`/expenses?month=${m}`)));
    // With device alerts on, the host already told this phone about payments.
    const inbox = await cachedGet<NotificationsDto>('/notifications').then((r) => r.data, () => null);
    const reminders = computeReminders({ meId: me.member.id, today: todayIso(), expenses: lists.flat(), notifications: prefs.push() ? [] : inbox?.items ?? [] });
    const seen = new Set((await localStore.metaGet<string[]>(SEEN_KEY)) ?? []);
    const fresh = reminders.filter((r) => !seen.has(r.key));
    for (const r of fresh) { await show(r).catch(() => undefined); seen.add(r.key); }
    if (fresh.length) await localStore.metaSet(SEEN_KEY, [...seen].slice(-MAX_SEEN));
    return fresh.length;
  })().finally(() => { checking = null; });
  return checking;
}
