import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

/** Runs the real service-worker file against a stand-in worker scope. */
function load(clients: { url: string; postMessage: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> }[] = []) {
  const on: Record<string, (e: unknown) => void> = {};
  const self = {
    addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f; }, location: { origin: 'https://h.test' },
    registration: { showNotification: vi.fn(async () => undefined) }, clients: { matchAll: vi.fn(async () => clients), openWindow: vi.fn(async () => undefined) },
  };
  new Function('self', readFileSync('public/push-sw.js', 'utf8'))(self);
  const fire = async (name: string, e: object) => { let p: Promise<unknown> = Promise.resolve(); on[name]!({ ...e, waitUntil: (x: Promise<unknown>) => { p = x; } }); await p; };
  return { self, fire };
}

describe('device alert handlers', () => {
  it('shows what the host sent, or a generic alert', async () => {
    const { self, fire } = load();
    await fire('push', { data: { json: () => ({ title: 'FlatMate', body: 'You have a payment update.', path: '/payments?payment=1', tag: '1' }) } });
    expect(self.registration.showNotification).toHaveBeenLastCalledWith('FlatMate', { body: 'You have a payment update.', tag: '1', icon: '/icon.svg', data: { path: '/payments?payment=1' } });
    await fire('push', { data: null });
    expect(self.registration.showNotification).toHaveBeenLastCalledWith('FlatMate', expect.objectContaining({ body: 'You have an update.', data: { path: '/' } }));
  });

  it('a tap opens the payment, in the open window when there is one', async () => {
    const tap = (path: unknown) => ({ notification: { close: vi.fn(), data: { path } } });
    const closed = load();
    await closed.fire('notificationclick', tap('/payments?payment=1'));
    expect(closed.self.clients.openWindow).toHaveBeenCalledWith('/payments?payment=1');
    await closed.fire('notificationclick', tap('//evil.test'));
    expect(closed.self.clients.openWindow).toHaveBeenLastCalledWith('/');
    const win = { url: 'https://h.test/expenses', postMessage: vi.fn(), focus: vi.fn() };
    const open = load([win]);
    await open.fire('notificationclick', tap('/payments?payment=2'));
    expect(win.postMessage).toHaveBeenCalledWith({ type: 'flatmate:open', path: '/payments?payment=2' });
    expect(win.focus).toHaveBeenCalled();
    expect(open.self.clients.openWindow).not.toHaveBeenCalled();
  });
});
