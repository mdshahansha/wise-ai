import { normaliseHostUrl } from '../src/services/client';
import { localStore } from '../src/offline/localStore';
import { prefs } from '../src/storage/prefs';
import { getDeviceId } from '../src/storage/secure';
import { makeStore } from '../src/store';
import { changeHost, connectHost, login, logout, restoreSession } from '../src/store/authSlice';

const ME = { member: { id: 'm1', displayName: 'Rehan', role: 'ADMIN', active: true, username: 'rehan', version: 1 }, flat: { id: 'f1', name: 'Flat' }, deviceId: '11111111-1111-4111-8111-111111111111' };
const json = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

let fetchSpy: jest.SpyInstance;
beforeEach(() => { prefs.setHostUrl(null); fetchSpy = jest.spyOn(globalThis, 'fetch'); });
afterEach(() => fetchSpy.mockRestore());

describe('normaliseHostUrl', () => {
  it('adds https and strips trailing slashes', () => expect(normaliseHostUrl(' host.ts.net:8443/ ')).toBe('https://host.ts.net:8443'));
  it('keeps an explicit http scheme', () => expect(normaliseHostUrl('http://192.168.1.5:8787')).toBe('http://192.168.1.5:8787'));
  it('rejects empty and spaced input', () => { expect(normaliseHostUrl('  ')).toBeNull(); expect(normaliseHostUrl('not a url')).toBeNull(); });
});

describe('auth flow', () => {
  it('first run needs a host', async () => {
    const store = makeStore();
    await store.dispatch(restoreSession());
    expect(store.getState().auth.status).toBe('needsHost');
  });

  it('connects to a host, signs in, stores device id, signs out', async () => {
    const store = makeStore();
    fetchSpy.mockImplementationOnce(() => json(200, { status: 'ok', version: '1' }));
    await store.dispatch(connectHost('host.ts.net'));
    expect(store.getState().auth).toMatchObject({ status: 'signedOut', hostUrl: 'https://host.ts.net' });
    expect(prefs.hostUrl()).toBe('https://host.ts.net');

    fetchSpy.mockImplementationOnce(() => json(200, ME));
    await store.dispatch(login({ username: ' rehan ', password: 'secret-pass' }));
    const [url, init] = fetchSpy.mock.calls[1];
    expect(url).toBe('https://host.ts.net/api/v1/auth/login');
    expect(init.headers['x-flatmate']).toBe('1');
    expect(JSON.parse(init.body)).toMatchObject({ username: 'rehan', password: 'secret-pass' });
    expect(store.getState().auth.status).toBe('signedIn');
    expect(await getDeviceId()).toBe(ME.deviceId);
    expect(prefs.username()).toBe('rehan');

    fetchSpy.mockImplementationOnce(() => json(200, { ok: true }));
    await store.dispatch(logout());
    expect(store.getState().auth).toMatchObject({ status: 'signedOut', me: null });
  });

  it('shows the host message for a wrong password', async () => {
    const store = makeStore();
    fetchSpy.mockImplementationOnce(() => json(200, { status: 'ok' }));
    await store.dispatch(connectHost('https://h.test'));
    fetchSpy.mockImplementationOnce(() => json(401, { error: { code: 'UNAUTHORIZED', message: 'Incorrect username or password' } }));
    await store.dispatch(login({ username: 'x', password: 'y' }));
    expect(store.getState().auth).toMatchObject({ status: 'signedOut', error: 'Incorrect username or password' });
  });

  it('rejects an unreachable host without saving it', async () => {
    const store = makeStore();
    fetchSpy.mockImplementationOnce(() => Promise.reject(new TypeError('Network request failed')));
    await store.dispatch(connectHost('https://down.test'));
    expect(store.getState().auth).toMatchObject({ status: 'booting', error: 'host.unreachable' });
    expect(prefs.hostUrl()).toBeNull();
  });

  it('restores: signed in with a live cookie, offline when unreachable, signed out on 401', async () => {
    prefs.setHostUrl('https://h.test');
    let store = makeStore();
    fetchSpy.mockImplementationOnce(() => json(200, ME));
    await store.dispatch(restoreSession());
    expect(store.getState().auth.status).toBe('signedIn');

    // Never signed in on this device before: no saved copy, so the offline screen shows.
    await localStore.clearAll();
    store = makeStore();
    fetchSpy.mockImplementationOnce(() => Promise.reject(new TypeError('offline')));
    await store.dispatch(restoreSession());
    expect(store.getState().auth.status).toBe('offline');

    store = makeStore();
    fetchSpy.mockImplementationOnce(() => json(401, { error: { code: 'UNAUTHORIZED', message: 'no' } }));
    await store.dispatch(restoreSession());
    expect(store.getState().auth.status).toBe('signedOut');

    store.dispatch(changeHost());
    expect(prefs.hostUrl()).toBeNull();
  });
});
