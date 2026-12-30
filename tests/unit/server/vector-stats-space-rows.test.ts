// #3388: the rows of a collection (stats, health) are the caller's space's own count for a named space.
import { afterAll, expect, spyOn, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-stats-space-rows-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.ORACLE_VECTOR_ENABLED = '1';
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const factory = await import('@/vector/factory.ts');
const caps = await import('@/vector/cpu-capabilities.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { defaultVectorStatsDeps } = await import('@/server/vector-stats.ts');
const { readVectorBackendHealth } = await import('@/vector/health.ts');
afterAll(() => { delete process.env.ORACLE_VECTOR_ENABLED; dbMod.closeDb(); rmSync(root, { recursive: true }); });

const now = Date.now();
dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('cedar', 'cedar', 'active', now, now);
dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'c-1', tenantId: 'cedar', type: 'learning', sourceFile: 'c.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now }).run();

spyOn(caps, 'localNativeVectorDisabledReason').mockReturnValue(undefined as never);
spyOn(caps, 'localVectorIndexMissingReason').mockReturnValue(undefined as never);
spyOn(factory, 'ensureVectorStoreConnected').mockResolvedValue({ getStats: async () => ({ count: 900 }) } as never);

test('stats rows: whole for no header, own for a named space', async () => {
  const key = Object.keys(factory.getEmbeddingModels())[0];
  expect(await defaultVectorStatsDeps.rows(key, 1000)).toBe(900);
  expect(await runWithTenant('cedar', () => defaultVectorStatsDeps.rows(key, 1000))).toBe(1);
});

test('health engine count: own for a named space', async () => {
  const whole = await readVectorBackendHealth();
  const named = await runWithTenant('cedar', () => readVectorBackendHealth());
  expect(whole.engines.find((e) => e.ok)?.count).toBe(900);
  expect(named.engines.find((e) => e.ok)?.count).toBe(1);
});
