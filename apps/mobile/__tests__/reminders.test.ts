import notifee from '@notifee/react-native';
import { checkReminders } from '../src/notifications/notifier';
import { computeReminders } from '../src/notifications/reminders';
import { localStore } from '../src/offline/localStore';
import { prefs } from '../src/storage/prefs';
import { makeStore } from '../src/store';
import { restoreSession } from '../src/store/authSlice';
import type { ExpenseDto, NotificationDto } from '../src/types/api';

const note = (o: Partial<NotificationDto>): NotificationDto => ({ id: 'n1', kind: 'PAYMENT_REQUEST', createdAt: '', readAt: null, group: null,
  payment: { id: 'p1', fromMemberId: 'b', toMemberId: 'me', createdBy: 'b', amount: 60000, paidOn: '2026-12-01', status: 'PENDING_VERIFICATION', cancelled: false }, ...o });
const exp = (o: Partial<ExpenseDto>): ExpenseDto => ({ id: 'e1', periodYm: '2026-12', categoryId: 'c', source: 'SHARED', title: 'Electricity', description: null, notes: null, total: 240000,
  expenseDate: '2026-12-01', billingFrom: null, billingTo: null, dueDate: '2026-12-04', allocationMethod: 'EQUAL', status: 'CONFIRMED', createdBy: 'me', version: 1, createdAt: '', updatedAt: '',
  shares: [{ memberId: 'me', amount: 60000, paid: 0 }], payers: [], ...o });
const base = { meId: 'me', today: '2026-12-05' };

describe('computeReminders', () => {
  it('unread payment notifications, with no name or amount', () => {
    expect(computeReminders({ ...base, notifications: [note({}), note({ id: 'n2', readAt: 'x' })], expenses: [] })).toEqual([{ key: 'n:n1', kind: 'payment', params: {} }]);
  });
  it('overdue, due soon, and not yet due', () => {
    const es = [exp({}), exp({ id: 'e2', dueDate: '2026-12-07' }), exp({ id: 'e3', dueDate: '2026-12-08' })];
    expect(computeReminders({ ...base, notifications: [], expenses: es }).map((r) => r.key)).toEqual(['overdue:e1', 'dueSoon:e2']);
  });
  it('skips paid shares, drafts, voids, no due date, and expenses I am not in', () => {
    const es = [exp({ shares: [{ memberId: 'me', amount: 60000, paid: 60000 }] }), exp({ status: 'DRAFT' }), exp({ status: 'VOID' }), exp({ dueDate: null }), exp({ shares: [{ memberId: 'x', amount: 1, paid: 0 }] })];
    expect(computeReminders({ ...base, notifications: [], expenses: es })).toEqual([]);
  });
});

describe('checkReminders', () => {
  const ME = { member: { id: 'me', displayName: 'Rehan', role: 'MEMBER' as const, active: true, username: 'rehan', version: 1 }, flat: { id: 'f', name: 'F' }, deviceId: 'd' };
  let fetchSpy: jest.SpyInstance;
  beforeEach(async () => {
    await localStore.clearAll();
    prefs.setHostUrl('https://h.test');
    prefs.setReminders(true);
    const store = makeStore();
    (notifee.displayNotification as jest.Mock).mockClear();
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      const body = u.endsWith('/auth/me') ? ME : u.endsWith('/members') ? [{ id: 'b', displayName: 'Bimal' }]
        : u.endsWith('/notifications') ? { unread: 1, items: [note({})] }
        : u.includes('/expenses?month=2026-12') ? [exp({})] : [];
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response);
    });
    await store.dispatch(restoreSession()); // sets the host the engine talks to
    jest.useFakeTimers({ now: new Date('2026-12-05T10:00:00'), doNotFake: ['setTimeout', 'setImmediate', 'nextTick', 'queueMicrotask'] });
  });
  afterEach(() => { fetchSpy.mockRestore(); jest.useRealTimers(); });

  it('shows each reminder once', async () => {
    expect(await checkReminders(ME)).toBe(2);
    expect((notifee.displayNotification as jest.Mock).mock.calls.map((c) => c[0].title)).toEqual(['Payment update', 'Payment overdue']);
    expect(await checkReminders(ME)).toBe(0);
    expect(notifee.displayNotification).toHaveBeenCalledTimes(2);
  });
  it('does nothing when reminders are off', async () => {
    prefs.setReminders(false);
    expect(await checkReminders(ME)).toBe(0);
    expect(notifee.displayNotification).not.toHaveBeenCalled();
  });
});
