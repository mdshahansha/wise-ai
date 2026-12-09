/**
 * Fresh test data for one e2e run, created through the host's own API (no direct DB writes).
 * Test-only accounts on a throwaway database; never point this at the real flat.
 */
export const TEST_USER = { username: 'e2e_admin', password: 'e2e-admin-pass-1' };

export async function seed(hostApi: string): Promise<void> {
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(hostApi + path, {
      method, headers: { 'x-flatmate': '1', 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0]!;
    const j = await r.json();
    if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j)}`);
    return j;
  };
  const me = await call('POST', '/setup', { flatName: 'E2E Flat', displayName: 'Asha Admin', ...TEST_USER, deviceName: 'E2E seed' });
  const ids: string[] = [me.member.id];
  for (const n of ['Ben', 'Chitra', 'Dev']) {
    ids.push((await call('POST', '/members', { displayName: n, username: n.toLowerCase(), password: `${n.toLowerCase()}-pass-12345`, role: 'MEMBER' })).id);
  }
  const cats = (await call('GET', '/categories')) as { id: string; kind: string; name: string }[];
  const bill = cats.find((c) => c.kind === 'BILL')!.id;
  const today = new Date().toISOString().slice(0, 10);
  await call('POST', '/expenses', {
    idempotencyKey: crypto.randomUUID(), source: 'SHARED', categoryId: bill, title: 'Electricity', total: 200000, expenseDate: today,
    payers: [{ memberId: ids[1], amount: 200000 }], split: { method: 'EQUAL', participants: ids },
  });
}
