/** A failed entity-vector batch fails the indexer run and records its message (#3378). */
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { VectorDocument } from '@/vector/types.ts';
import { fakeStore, seedDoc, tenantIndexerDb } from './start-kit.ts';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const isolatedDataDir = mkdtempSync(join(tmpdir(), 'indexer-entity-fail-'));
process.env.ORACLE_DATA_DIR = isolatedDataDir;
const { default: startRoute } = await import('@/routes/indexer/start.ts');

afterAll(() => {
  rmSync(isolatedDataDir, { recursive: true, force: true });
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedDataDir;
});

test('POST /api/indexer/start reports an entity batch failure instead of a clean finish', async () => {
  const sqlite = tenantIndexerDb();
  seedDoc(sqlite, 'idx-entity-fail', 'default', 'Alpha Project notes', 1);
  const added: VectorDocument[] = [];
  const tasks: Promise<void>[] = [];
  const app = new Elysia().use(startRoute.with({
    createDb: () => ({ sqlite } as any),
    createStore: (preset: any) => String(preset.collection).endsWith('_entities')
      ? { ...fakeStore([]), addDocuments: async () => { throw new Error('entity embed failed'); } }
      : fakeStore(added),
    getModels: () => ({ nomic: { collection: 'test', model: 'nomic-embed-text' } } as any),
    runInBackground: (task) => tasks.push(task),
  }));
  try {
    const res = await app.handle(new Request('http://local/api/indexer/start', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'nomic', batchSize: 10 }),
    }));
    await Promise.all(tasks);
    const status = sqlite.prepare('SELECT error FROM indexing_status WHERE id = 1').get() as { error: string | null };
    expect(res.status).toBe(200);
    expect(added.map((doc) => doc.id)).toEqual(['idx-entity-fail']);
    expect(status.error).toBe('entity embed failed');
  } finally {
    sqlite.close();
  }
});
