// #3328: host.indexing.enqueue with no tenant queued jobs for any tenant's document. No tenant = the default tenant.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openWithAcmeDoc } from './_kit.ts';
import { createHostIndexing } from '@/plugins/sdk/indexing.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openWithAcmeDoc>>;
const registry = { models: () => ({ a: { collection: 'col_a', model: 'ma' } }), store: async () => { throw new Error('unused'); }, embedder: () => { throw new Error('unused'); } };
beforeAll(async () => { env = await openWithAcmeDoc(); setHostVectorBackend(registry as never); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('no tenant: enqueue of another tenant\'s document queues nothing and reports it', async () => {
  const result = await createHostIndexing().enqueue(['acme-doc']);
  expect(result.jobs).toEqual([]);
  expect(result.errors).toEqual(['acme-doc: no such document']);
  expect(env.dbMod.sqlite.prepare("SELECT COUNT(*) AS n FROM indexing_jobs WHERE doc_id = 'acme-doc'").get()).toEqual({ n: 0 });
});
