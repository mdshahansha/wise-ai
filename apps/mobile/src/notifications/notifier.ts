import notifee, { AndroidImportance, AuthorizationStatus } from '@notifee/react-native';
import i18n from '../localization/i18n';
import { localStore } from '../offline/localStore';
import { cachedGet } from '../offline/syncEngine';
import { prefs } from '../storage/prefs';
import type { ExpenseDto, MemberDto, MeDto, PaymentDto } from '../types/api';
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
    body: i18n.t(`notify.${r.kind}.body`, r.params),
    android: { channelId, pressAction: { id: 'default' } },
  });
}

let checking: Promise<number> | null = null;
/** Fetch (or read saved) payments and expenses for this and last month, then show new reminders. */
export function checkReminders(me: MeDto): Promise<number> {
  checking ??= (async () => {
    if (!prefs.reminders()) return 0;
    const months = [currentYearMonth(), shiftMonth(currentYearMonth(), -1)];
    const get = <T,>(p: string) => cachedGet<T>(p).then((r) => r.data, () => [] as unknown as T);
    const [members, ...lists] = await Promise.all([
      get<MemberDto[]>('/members'),
      ...months.map((m) => get<PaymentDto[]>(`/payments?month=${m}`)),
      ...months.map((m) => get<ExpenseDto[]>(`/expenses?month=${m}`)),
    ]);
    const names = new Map((members as MemberDto[]).map((m) => [m.id, m.displayName]));
    const reminders = computeReminders({
      meId: me.member.id, isAdmin: me.member.role === 'ADMIN', today: todayIso(),
      payments: (lists.slice(0, 2) as PaymentDto[][]).flat(), expenses: (lists.slice(2) as ExpenseDto[][]).flat(),
      nameOf: (id) => names.get(id) ?? '—',
    });
    const seen = new Set((await localStore.metaGet<string[]>(SEEN_KEY)) ?? []);
    const fresh = reminders.filter((r) => !seen.has(r.key));
    for (const r of fresh) { await show(r).catch(() => undefined); seen.add(r.key); }
    if (fresh.length) await localStore.metaSet(SEEN_KEY, [...seen].slice(-MAX_SEEN));
    return fresh.length;
  })().finally(() => { checking = null; });
  return checking;
}
