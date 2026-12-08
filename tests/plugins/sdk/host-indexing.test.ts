/** host.indexing.enqueue (#3153): core's enqueueIndexJob for documents that exist, so a plugin never writes indexing_jobs. */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHost } from '@/plugins/sdk/host.ts';
import { createHostIndexing, MAX_ENQUEUE_IDS } from '@/plugins/sdk/indexing.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const jobs = () => env.dbMod.sqlite.prepare('SELECT doc_id AS doc, model_key AS model, collection, status FROM indexing_jobs ORDER BY doc_id, model_key').all() as Array<{ doc: string; model: string; collection: string; status: string }>;
const registry = { models: () => ({ a: { collection: 'col_a', model: 'ma' }, b: { collection: 'col_b', model: 'mb' } }), store: async () => { throw new Error('unused'); }, embedder: () => { throw new Error('unused'); } };

beforeAll(async () => {
  env = await openSdkTestDb();
  const now = Date.now();
  env.dbMod.sqlite.prepare('INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('acme', 'acme', 'active', now, now);
  env.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES ('doc-acme', 'learning', 'ψ/acme.md', '[]', ?, ?, ?, 'acme')").run(now, now, now);
});
beforeEach(() => { env.dbMod.sqlite.exec('DELETE FROM indexing_jobs'); setHostVectorBackend(registry as never); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

describe('host.indexing.enqueue', () => {
  test('is there only when host.needs names indexing', () => {
    const make = (needs: string[]) => createHost({ name: 'p', version: '1', dir: '/p', config: {}, host: { needs } });
    expect(typeof make(['indexing']).indexing?.enqueue).toBe('function');
    expect(make(['documents', 'db']).indexing).toBeUndefined();
  });

  test('one pending job per document and model of the registry by default', async () => {
    const result = await createHostIndexing().enqueue(['doc-widget', 'doc-other']);
    expect(result.errors).toEqual([]);
    expect(result.skipped).toBe(0);
    expect(result.jobs.map((j) => `${j.docId}/${j.modelKey}/${j.collection}`).sort()).toEqual(['doc-other/a/col_a', 'doc-other/b/col_b', 'doc-widget/a/col_a', 'doc-widget/b/col_b']);
    expect(jobs()).toEqual([
      { doc: 'doc-other', model: 'a', collection: 'col_a', status: 'pending' }, { doc: 'doc-other', model: 'b', collection: 'col_b', status: 'pending' },
      { doc: 'doc-widget', model: 'a', collection: 'col_a', status: 'pending' }, { doc: 'doc-widget', model: 'b', collection: 'col_b', status: 'pending' },
    ]);
  });

  test('models narrows it; a model not in the registry throws and queues nothing', async () => {
    const indexing = createHostIndexing();
    expect((await indexing.enqueue(['doc-widget'], ['b'])).jobs.map((j) => j.modelKey)).toEqual(['b']);
    await expect(indexing.enqueue(['doc-other'], ['b', 'zzz'])).rejects.toThrow('no embedding model "zzz" (configured: a, b)');
    expect(jobs().map((j) => j.doc)).toEqual(['doc-widget']);
  });

  test('a document that already has a pending job for a model is skipped for it, and queued for the others', async () => {
    const indexing = createHostIndexing();
    await indexing.enqueue(['doc-widget'], ['a']);
    const again = await indexing.enqueue(['doc-widget']);
    expect(again.skipped).toBe(1);
    expect(again.jobs.map((j) => j.modelKey)).toEqual(['b']);
    expect(jobs().length).toBe(2);
    env.dbMod.sqlite.exec("UPDATE indexing_jobs SET status = 'done'");
    expect((await indexing.enqueue(['doc-widget'])).jobs.length).toBe(2); // finished jobs do not block a re-index
  });

  test('an id that is not a document is an error line and the rest still queue; duplicate ids queue once', async () => {
    const result = await createHostIndexing().enqueue(['ghost', 'doc-widget', 'doc-widget'], ['a']);
    expect(result.errors).toEqual(['ghost: no such document']);
    expect(result.jobs.length).toBe(1);
  });

  test('inside a tenant another tenant\'s document is not queued', async () => {
    const { runWithTenant } = await import('@/middleware/tenant.ts');
    const result = await runWithTenant('acme', () => createHostIndexing().enqueue(['doc-widget', 'doc-acme'], ['a']));
    expect(result.errors).toEqual(['doc-widget: no such document in tenant acme']);
    expect(jobs().map((j) => j.doc)).toEqual(['doc-acme']);
  });

  test('a failing insert is reported and does not stop the others', async () => {
    env.dbMod.sqlite.exec('CREATE TRIGGER no_widget BEFORE INSERT ON indexing_jobs WHEN NEW.doc_id = \'doc-widget\' BEGIN SELECT RAISE(ABORT, \'jobs table says no\'); END');
    try {
      const result = await createHostIndexing().enqueue(['doc-widget', 'doc-other'], ['a']);
      expect(result.errors).toEqual(['doc-widget (a): failed to enqueue: jobs table says no']);
      expect(result.jobs.map((j) => j.docId)).toEqual(['doc-other']);
    } finally { env.dbMod.sqlite.exec('DROP TRIGGER no_widget'); }
  });

  test('refuses what is not a list of ids, and more than the limit', async () => {
    const indexing = createHostIndexing();
    await expect(indexing.enqueue('doc-widget' as never)).rejects.toThrow('needs an array of document ids');
    await expect(indexing.enqueue([''])).rejects.toThrow('needs an array of document ids');
    await expect(indexing.enqueue(Array.from({ length: MAX_ENQUEUE_IDS + 1 }, (_, i) => `d${i}`))).rejects.toThrow('takes up to 1000 ids');
    expect(jobs()).toEqual([]);
  });
});
