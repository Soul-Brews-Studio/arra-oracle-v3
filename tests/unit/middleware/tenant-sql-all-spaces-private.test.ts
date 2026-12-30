/** tenantSql inside an allowed all-spaces read still leaves private spaces out (#3374). */
import { afterEach, expect, test } from 'bun:test';
import { createTenantFetch, tenantSql } from '@/middleware/tenant.ts';

const saved = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved; });

test('an all-spaces read gets a NOT IN clause for every private space', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  let seen: unknown;
  const handler = createTenantFetch((() => { seen = tenantSql('d'); return new Response('ok'); }) as never, () => null);
  expect((await handler(new Request('http://x/', { headers: { 'X-Oracle-Tenant': '*' } }))).status).toBe(200);
  expect(seen).toEqual({ clause: 'AND lower(d.tenant_id) NOT IN (?)', params: ['relic'] });
});
