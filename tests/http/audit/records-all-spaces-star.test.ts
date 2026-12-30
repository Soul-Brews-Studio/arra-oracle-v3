// A write made while serving an all-spaces read (Everything) is recorded under '*', not under the default space (#3388),
// so the default space's audit page does not show rows another space's search caused.
import { afterAll, expect, test } from 'bun:test';
import { dbMod, clear } from './audit-kit.ts';
import { createTenantFetch } from '@/middleware/tenant.ts';
import { runWithDbRequestContext } from '@/middleware/db-context.ts';

afterAll(clear);

test('inside an all-spaces request the row carries *', async () => {
  const handler = createTenantFetch(() => runWithDbRequestContext('star-1', () => {
    dbMod.db.insert(dbMod.settings).values({ key: 'star-key', value: 'x', updatedAt: 1 }).run();
    return new Response('ok');
  }), () => null);
  await handler(new Request('http://local/x', { headers: { 'X-Oracle-Tenant': '*' } }));
  const row = dbMod.sqlite.prepare("SELECT tenant_id FROM audit_log WHERE request_id = 'star-1'").get() as { tenant_id: string } | null;
  expect(row?.tenant_id).toBe('*');
});

test("the default space's read does not list it; the admin's all-spaces read does", async () => {
  const { ask, ids } = await import('./audit-kit.ts');
  expect(ids((await ask({ 'X-Oracle-Tenant-Token': 'tok-default', 'X-Oracle-Tenant': 'default' })).body)).not.toContain('star-1');
  expect(ids((await ask({ 'X-Oracle-Tenant': '*', Authorization: 'Bearer master-secret' })).body)).toContain('star-1');
});
