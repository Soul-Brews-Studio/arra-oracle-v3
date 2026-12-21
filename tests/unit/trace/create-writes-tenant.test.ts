// createTrace stamps the active tenant (chain search and the MCP tools call it directly, #3369).
import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'trace-tenant-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const { db, traceLog, resetDefaultDatabaseForTests } = await import('@/db/index.ts');
resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { createTrace } = await import('@/trace/store.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { eq } = await import('drizzle-orm');
const tenantOf = (id: string) => db.select().from(traceLog).where(eq(traceLog.traceId, id)).get()?.tenantId;

test('inside a tenant the trace lands in it; outside, in default', () => {
  const inCedar = runWithTenant('cedar', () => createTrace({ query: 'a' }).traceId);
  expect(tenantOf(inCedar)).toBe('cedar');
  expect(tenantOf(createTrace({ query: 'b' }).traceId)).toBe('default');
});
