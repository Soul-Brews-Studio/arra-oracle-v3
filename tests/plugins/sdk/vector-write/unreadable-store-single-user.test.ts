/** #3388: on a server with no named space, a default-space plugin adds, updates and deletes its rowless vectors on a store that reads nothing back by id. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, keys: process.env.ORACLE_TENANT_API_KEYS, priv: process.env.ORACLE_PRIVATE_SPACES };
let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => {
  delete process.env.ORACLE_TENANT_TOKENS; delete process.env.ORACLE_TENANT_API_KEYS; delete process.env.ORACLE_PRIVATE_SPACES;
  env = await openSdkTestDb();
});
afterAll(() => {
  setHostVectorBackend(null); env.close();
  for (const [name, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_TENANT_API_KEYS', saved.keys], ['ORACLE_PRIVATE_SPACES', saved.priv]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

test('no header and an explicit default: add, update, delete', async () => {
  const held = stampedStore({ 'memory:old': {} }, { readsById: false });
  const store = await createHostVector('memory-tiers', true).connect();
  await store.addDocuments([{ id: 'memory:a', document: 'one', metadata: {} }]);
  await store.addDocuments([{ id: 'memory:a', document: 'two', metadata: {} }, { id: 'memory:old', document: 'new', metadata: {} }]);
  expect([held.get('memory:a')?.document, held.get('memory:old')?.document]).toEqual(['two', 'new']);
  await runWithTenant('default', () => store.deleteDocuments(['memory:a', 'memory:old']));
  expect(held.size).toBe(0);
});

test('the first named space ends it: its token alone is enough', async () => {
  const held = stampedStore({}, { readsById: false });
  const store = await createHostVector('memory-tiers', true).connect();
  process.env.ORACLE_TENANT_TOKENS = ['cedar', 'x'.repeat(24)].join('=');
  try {
    await expect(store.addDocuments([{ id: 'memory:b', document: 'one', metadata: {} }])).rejects.toThrow(/cannot say whose/);
  } finally { delete process.env.ORACLE_TENANT_TOKENS; }
  expect(held.size).toBe(0);
});
