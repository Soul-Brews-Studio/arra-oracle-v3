// #3458, gates B1-B2 on both engines: the shared store made by the factory refuses a private space, the new methods included.
import '@tests/_support/own-data-dir.ts';
import { afterEach, describe, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { createVectorStore } from '@/vector/factory.ts';
import { PrivateSpaceSharedVectorRefused } from '@/vector/shared-vector-guard.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { doc, ENGINES, freshDir } from '@tests/_support/two-engines-kit.ts';

let undo = () => {};
afterEach(() => undo());
const METHODS = ['addDocuments', 'addDocumentsGuarded', 'deleteDocuments', 'deleteDocumentsGuarded', 'query', 'queryById', 'getAllMetadata', 'getAllEmbeddings', 'getMetadataByIds'] as const;

for (const engine of ENGINES) describe(engine, () => {
  test('every method that carries text or rows is refused for a private space', async () => {
    undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic' });
    const dir = freshDir(engine);
    const store = createVectorStore({ type: engine, collectionName: 'two', dataPath: engine === 'lancedb' ? dir : `${dir}/vectors.db`, embeddingProvider: 'none' });
    for (const method of METHODS) {
      const call = () => (store[method] as (...args: unknown[]) => Promise<unknown>)([doc('a', 'relic')], () => {});
      await expect(runWithTenant('relic', call), method).rejects.toBeInstanceOf(PrivateSpaceSharedVectorRefused);
    }
  });
});
