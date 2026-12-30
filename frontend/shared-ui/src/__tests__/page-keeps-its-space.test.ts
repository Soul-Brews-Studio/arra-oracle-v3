/**
 * All tabs share the kept choice, and what another tab chooses changes nothing on a page that is open: a note typed for one space must not land
 * in another, and the default space is open to everybody. The choice counts from the next load on.
 */
import { beforeEach, expect, test } from 'bun:test';

(globalThis as Record<string, unknown>).refusalKept = [['arra-tenant@http://localhost:47778', 'cedar'], ['arra-space@http://localhost:47778', 'self']];
const { ask, kept, sent, space, TENANT } = await import('./refusal-env');
const SPACE = TENANT.replace('arra-tenant', 'arra-space');

/** What another tab does: it writes to the storage, and this page's code does not run. */
const otherTab = (tenant: string, chosen: string) => { for (const [key, value] of [[TENANT, tenant], [SPACE, chosen]] as const) if (value) kept.set(key, value); else kept.delete(key); };
const stands = () => [space.getTenant(), space.getSpace(), space.spaceParam()];
beforeEach(() => { sent.length = 0; });

test('a page stands where the kept choice was when it was loaded', () => {
  otherTab('', '');
  expect(stands()).toEqual(['cedar', 'self', '&space=self']);
});

for (const [from, to] of [['cedar', ''], ['', 'cedar'], ['cedar', 'maple'], ['cedar', '*'], ['*', 'cedar']] as const) {
  test(`"${from}" here, "${to}" chosen elsewhere: what it asks for, writes and shows stays here`, async () => {
    space.setTenant(from);
    space.setSpace('all');
    otherTab(to, 'hub:maple');
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) await ask('/api/v1/list', { method });
    await ask('/api/auth/logout', { method: 'POST' });
    const write = from === '*' ? null : from || null; // Everything is for reading: a write goes to the default space
    expect(sent.map(({ tenant }) => tenant)).toEqual([from || null, write, write, write, write, write]);
    expect(stands()).toEqual([from, 'all', '']);
    expect(kept.get(TENANT) ?? '').toBe(to); // nor does this page touch the other tab's choice
  });
}

test('a page that names a space itself keeps it, and what belongs to no space carries none', async () => {
  space.setTenant('cedar');
  await ask('/api/v1/tenants');
  await ask('/api/v1/learn', { method: 'POST', body: '{}', headers: { 'X-Oracle-Tenant': 'maple' } });
  expect(sent.map(({ tenant }) => tenant)).toEqual([null, 'maple']);
});
