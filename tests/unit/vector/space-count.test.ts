// #3388: a named space is told its own vector count, never the whole store's; default and all-spaces keep the whole.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-space-count-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { spaceVectorCount } = await import('@/vector/space-count.ts');
afterAll(() => { dbMod.closeDb(); rmSync(root, { recursive: true }); });

const now = Date.now();
for (const [id, tenant] of [['a-1', 'cedar'], ['a-2', 'cedar'], ['d-1', 'default']] as const) {
  dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(tenant, tenant, 'active', now, now);
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, tenantId: tenant, type: 'learning', sourceFile: `${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now }).run();
}

test('named space: its own document count', () => expect(runWithTenant('cedar', () => spaceVectorCount(500))).toBe(2));
test('named space never above the store', () => expect(runWithTenant('cedar', () => spaceVectorCount(1))).toBe(1));
test('named space with no documents: zero', () => expect(runWithTenant('empty', () => spaceVectorCount(500))).toBe(0));
test('no tenant (default or all-spaces): the whole count', () => expect(spaceVectorCount(500)).toBe(500));
test('explicit default header: the whole count', () => expect(runWithTenant('default', () => spaceVectorCount(500))).toBe(500));
