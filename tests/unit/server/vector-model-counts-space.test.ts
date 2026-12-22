// #3388: GET /api/vector/index/models counts the whole store; a named space is told its own number.
import { afterAll, expect, spyOn, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-model-counts-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const factory = await import('@/vector/factory.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { localVectorOperations } = await import('@/server/vector-operations.ts');
afterAll(() => { dbMod.closeDb(); rmSync(root, { recursive: true }); });

const now = Date.now();
dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('cedar', 'cedar', 'active', now, now);
dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'c-1', tenantId: 'cedar', type: 'learning', sourceFile: 'c.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now }).run();
const fake = { connect: async () => {}, close: async () => {}, getStats: async () => ({ count: 900 }) } as never;
spyOn(factory, 'createVectorStore').mockReturnValue(fake);
spyOn(factory, 'createVectorStoreForModel').mockReturnValue(fake);

test('modelStats: whole count for no header, own for a named space', async () => {
  const whole = Object.values(await localVectorOperations.modelStats());
  const named = Object.values(await runWithTenant('cedar', () => localVectorOperations.modelStats()));
  expect(whole.length).toBeGreaterThan(0);
  expect(whole.every((m) => m.count === 900)).toBe(true);
  expect(named.every((m) => m.count === 1)).toBe(true);
});

