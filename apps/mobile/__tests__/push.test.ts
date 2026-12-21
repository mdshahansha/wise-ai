import { getMessaging, getToken, deleteToken } from '@react-native-firebase/messaging';
import { dropPushToken, paymentIn, PushUnavailable, startPush, turnOnPush } from '../src/notifications/push';
import { prefs } from '../src/storage/prefs';

const ID = '11111111-2222-4333-8444-555555555555';
const withFirebase = () => (getMessaging as jest.Mock).mockReturnValue({});
let fetchSpy: jest.SpyInstance;
beforeEach(() => {
  (getMessaging as jest.Mock).mockImplementation(() => { throw new Error('no app'); });
  (deleteToken as jest.Mock).mockClear();
  prefs.setPush(false);
  fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ on: true }) } as Response);
});
afterEach(() => fetchSpy.mockRestore());

it('a build without Firebase says so, and nothing else breaks', async () => {
  await expect(turnOnPush('https://h.test', false)).rejects.toBeInstanceOf(PushUnavailable);
  expect(prefs.push()).toBe(false);
  expect(() => startPush('https://h.test', () => undefined)()).not.toThrow();
});
it('turning on sends the token with details hidden; signing out deletes it', async () => {
  withFirebase();
  await turnOnPush('https://h.test', false);
  const [url, init] = fetchSpy.mock.calls[0];
  expect([url, init.method, JSON.parse(init.body)]).toEqual(['https://h.test/api/v1/push', 'PUT', { kind: 'FCM', address: 'fcm-token', locale: 'en', showDetails: false }]);
  expect(getToken).toHaveBeenCalled();
  expect(prefs.push()).toBe(true);
  await dropPushToken();
  expect(deleteToken).toHaveBeenCalledTimes(1);
  expect(prefs.push()).toBe(false);
});
it('opens only payment links from alerts', () => {
  expect(paymentIn({ data: { path: `/payments?payment=${ID}` } })).toEqual({ id: ID });
  expect(paymentIn({ data: { path: `/groups/${ID}?payment=${ID}` } })).toEqual({ id: ID, groupId: ID });
  for (const path of ['https://evil.test', '/settings', '/payments?payment=../x', `/settings?payment=${ID}`, `/groups/x?payment=${ID}`]) expect(paymentIn({ data: { path } })).toBeNull();
  expect(paymentIn(null)).toBeNull();
});
