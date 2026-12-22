/** #3388: a collection's health count, read inside a named space, is that space's own count, never the shared store's. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { seedSpaces } from '@tests/plugins/sdk/_stamped-store.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { generateDefaultConfig } from '@/vector/config.ts';
import { registerVectorEngine, unregisterVectorEngine } from '@/vector/engine-registry.ts';
import { inspectCollection } from '@/routes/vector/config-api-utils.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => {
  env = await openSdkTestDb();
  seedSpaces(env.dbMod);
  registerVectorEngine({
    name: 'count-probe', plugin: 'test',
    create: () => ({ name: 'count-probe', connect: async () => {}, close: async () => {}, ensureCollection: async () => {}, deleteCollection: async () => {}, addDocuments: async () => {}, query: async () => ({}), queryById: async () => ({}), getCollectionInfo: async () => ({}), getStats: async () => ({ count: 5 }) }) as never,
  });
});
afterAll(() => { unregisterVectorEngine('count-probe'); env.close(); });

const count = async (tenant: string | undefined) => {
  const config = { ...generateDefaultConfig(), enabled: true };
  const col = { collection: 'probe_docs', model: 'm', provider: 'none', adapter: 'count-probe' } as never;
  config.collections = { probe: col };
  const health = await runWithTenant(tenant, () => inspectCollection('probe', col, config));
  expect(health.error).toBeUndefined();
  return health.count;
};

test('cedar is told its one document, not the store\'s five; the default space keeps the whole count', async () => {
  expect(await count('cedar')).toBe(1);
  expect(await count('maple')).toBe(1);
  expect(await count(undefined)).toBe(5);
});
