import { ApiError, createApi, NETWORK } from '../src/services/api';

const reply = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

afterEach(() => jest.restoreAllMocks());

test('sends the CSRF header and parses JSON', async () => {
  const spy = jest.spyOn(globalThis, 'fetch').mockImplementation(() => reply(200, { status: 'ok', version: '0.6.0' }));
  await expect(createApi('https://host.ts.net:8787/').health()).resolves.toEqual({ status: 'ok', version: '0.6.0' });
  const [url, init] = spy.mock.calls[0]!;
  expect(url).toBe('https://host.ts.net:8787/api/v1/health');
  expect((init!.headers as Record<string, string>)['x-flatmate']).toBe('1');
});

test('maps FlatMate error bodies', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(() => reply(403, { error: { code: 'FORBIDDEN', message: 'Admin permission required' } }));
  await expect(createApi('http://h').get('/audit')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
});

test('treats a failed fetch or a bare proxy 5xx as host unreachable', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementationOnce(() => Promise.reject(new TypeError('Network request failed')));
  await expect(createApi('http://h').get('/members')).rejects.toMatchObject({ code: NETWORK });
  jest.spyOn(globalThis, 'fetch').mockImplementationOnce(() => reply(502, null));
  await expect(createApi('http://h').get('/members')).rejects.toBeInstanceOf(ApiError);
});
