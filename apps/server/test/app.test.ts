import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';

describe('server skeleton', () => {
  it('health responds', async () => {
    const res = await buildApp().inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok' });
  });
  it('split preview uses engine and excludes non-participants', async () => {
    const res = await buildApp().inject({
      method: 'POST',
      url: '/api/v1/expenses/preview-split',
      payload: { total: 200000, split: { method: 'EQUAL', participants: ['A', 'B', 'C'] } },
    });
    expect(res.json().shares.map((s: { amount: number }) => s.amount)).toEqual([66667, 66667, 66666]);
  });
  it('rejects invalid input with VALIDATION error', async () => {
    const res = await buildApp().inject({
      method: 'POST',
      url: '/api/v1/expenses/preview-split',
      payload: { total: 1.5, split: { method: 'EQUAL', participants: [] } },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION');
  });
  it('rejects custom split not summing to total', async () => {
    const res = await buildApp().inject({
      method: 'POST',
      url: '/api/v1/expenses/preview-split',
      payload: { total: 1000, split: { method: 'CUSTOM', amounts: [{ memberId: 'A', amount: 10 }] } },
    });
    expect(res.statusCode).toBe(400);
  });
  it('refuses to bind to all interfaces', () => {
    expect(() => loadConfig({ FLATMATE_HOST: '0.0.0.0' })).toThrow(/all interfaces/);
    expect(loadConfig({}).FLATMATE_HOST).toBe('127.0.0.1');
  });
});
