// Studio's Everything (X-Oracle-Tenant: *) lists traces from every space, each row saying which (#3369).
import { expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/traces-kit.ts';

test('GET /api/traces under * returns rows from both spaces with a tenant', async () => {
  const { status, body } = await ask('/api/traces', EVERYTHING);
  expect(status).toBe(200);
  const tenants = new Set(body.traces.map((t: any) => t.tenant));
  expect(tenants.has('blue-river') && tenants.has('cedar')).toBe(true);
  expect(body.total).toBe(4);
});

test('a single space still lists only its own traces, without a tenant field', async () => {
  const { body } = await ask('/api/traces', { 'x-oracle-tenant': 'cedar' });
  expect(body.traces.map((t: any) => t.traceId).sort()).toEqual(['cedar-child', 'cedar-root']);
  expect(body.traces[0].tenant).toBeUndefined();
});
