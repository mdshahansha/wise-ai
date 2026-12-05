import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp, type AppOptions } from '../src/app';
import { openDatabase, type DB } from '../src/database/db';
import { resetRateLimits } from '../src/modules/auth';

export interface Client {
  cookie: string;
  memberId: string;
  deviceId: string;
  get: (url: string) => Promise<LightMyRequestResponse>;
  send: (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) => Promise<LightMyRequestResponse>;
}

export const PASSWORD = 'correct-horse-battery';

export function client(app: FastifyInstance, cookie = '', memberId = '', deviceId = ''): Client {
  const headers = () => ({ cookie, 'x-flatmate': '1' });
  return {
    cookie, memberId, deviceId,
    get: (url) => app.inject({ method: 'GET', url, headers: headers() }),
    send: (method, url, payload) => app.inject({ method, url, headers: headers(), payload: payload as object }),
  };
}

export function cookieOf(res: LightMyRequestResponse): string {
  const raw = res.headers['set-cookie'];
  const header = Array.isArray(raw) ? raw[0]! : String(raw);
  return header.split(';')[0]!;
}

export async function login(app: FastifyInstance, username: string, password = PASSWORD, deviceId?: string): Promise<Client> {
  const res = await client(app).send('POST', '/api/v1/auth/login', { username, password, deviceId, deviceName: 'Test' });
  if (res.statusCode !== 200) throw new Error(`login ${username} failed: ${res.body}`);
  const me = res.json();
  return client(app, cookieOf(res), me.member.id, me.deviceId);
}

/** Flat with admin "aarav" + members riya, kabir, neha. */
export async function setupFlat(opts: AppOptions = {}): Promise<{ app: FastifyInstance; db: DB; admin: Client; members: Client[] }> {
  resetRateLimits();
  const db = openDatabase(':memory:');
  const app = buildApp(db, opts);
  const res = await client(app).send('POST', '/api/v1/setup', { flatName: 'Flat 4B', displayName: 'Aarav', username: 'aarav', password: PASSWORD });
  if (res.statusCode !== 201) throw new Error(res.body);
  const admin = client(app, cookieOf(res), res.json().member.id, res.json().deviceId);
  for (const [displayName, username] of [['Riya', 'riya'], ['Kabir', 'kabir'], ['Neha', 'neha']] as const) {
    const r = await admin.send('POST', '/api/v1/members', { displayName, username, password: PASSWORD });
    if (r.statusCode !== 201) throw new Error(r.body);
  }
  const members = [await login(app, 'riya'), await login(app, 'kabir'), await login(app, 'neha')];
  return { app, db, admin, members };
}

export async function categoryId(c: Client, name: string): Promise<string> {
  const cats = (await c.get('/api/v1/categories')).json() as { id: string; name: string }[];
  return cats.find((x) => x.name === name)!.id;
}
