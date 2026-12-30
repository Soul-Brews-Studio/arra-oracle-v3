// #3383: a read by path logs the caller's own doc id, not another tenant's row for the same source_file.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { noteRead } from '@/tools/read-log.ts';
import { ctx, dbMod, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);

test('noteRead by source_file resolves the id under the caller\'s tenant', async () => {
  plant('ψ/memory/s.md', 'x', 'cedar', 'a-cedar');
  plant('ψ/memory/s.md', 'x', 'maple', 'z-maple');
  await runWithTenant('maple', () => noteRead(ctx, undefined, 'ψ/memory/s.md', null));
  const rows = dbMod.sqlite.prepare('SELECT document_id, tenant_id FROM document_access').all() as Array<{ document_id: string; tenant_id: string }>;
  expect(rows).toEqual([{ document_id: 'z-maple', tenant_id: 'maple' }]);
});
