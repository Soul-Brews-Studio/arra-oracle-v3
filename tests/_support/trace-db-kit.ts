// A fresh database for trace unit tests, plus who-owns-what helpers (#3369).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'arra-trace-db-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_REPO_ROOT = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
export const { runWithTenant } = await import('@/middleware/tenant.ts');
const { eq } = await import('drizzle-orm');

/** The tenant_id stored on a trace row. */
export const tenantOf = (traceId: string) =>
  dbMod.db.select().from(dbMod.traceLog).where(eq(dbMod.traceLog.traceId, traceId)).get()?.tenantId;

/** Insert a bare trace in a tenant. */
export function seedTrace(traceId: string, tenantId: string, extra: Record<string, unknown> = {}) {
  const now = Date.now();
  dbMod.db.insert(dbMod.traceLog).values({ traceId, tenantId, query: `q ${traceId}`, createdAt: now, updatedAt: now, ...extra }).run();
}

/** The JSON body of an MCP tool answer. */
export const toolJson = (answer: { content: Array<{ text: string }> }) => JSON.parse(answer.content[0]!.text);
