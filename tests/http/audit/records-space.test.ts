// A write made inside a request is recorded with the space it was made in (#3388), so the read above can scope by it.
import { afterAll, expect, test } from 'bun:test';
import { dbMod, clear } from './audit-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { runWithDbRequestContext } from '@/middleware/db-context.ts';

afterAll(clear);

test('the audit observer stores the active tenant on the row', () => {
  runWithTenant('blue', () => runWithDbRequestContext('rec-1', () => {
    dbMod.db.insert(dbMod.settings).values({ key: 'rec-key', value: 'x', updatedAt: 1 }).run();
  }));
  const row = dbMod.sqlite.prepare("SELECT tenant_id FROM audit_log WHERE request_id = 'rec-1'").get() as { tenant_id: string } | null;
  expect(row?.tenant_id).toBe('blue');
});
