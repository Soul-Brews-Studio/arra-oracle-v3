import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); (await import('@/plugins/sdk/documents-index.ts')).setHostIndexModels(() => ({ m: { collection: 'c' } })); });
afterAll(() => { void import('@/plugins/sdk/documents-index.ts').then((m) => m.setHostIndexModels(null)); env.close(); });

test('{ vectors: false } stores and indexes full-text but queues no vector job; the default queues one', async () => {
  const { createHost } = await import('@/plugins/sdk/host.ts');
  const put = createHost({ name: 'relic', version: '1', dir: '/p', config: {}, host: { needs: ['documents.put'] } }).documents!.put!;
  const quiet = await put([{ id: 'n1', type: 'memory', content: 'quiet note' }], { vectors: false });
  expect(quiet).toMatchObject({ ids: ['plugin_relic_n1'], jobs: 0, errors: [], superseded: [] });
  expect(env.count('SELECT COUNT(*) AS n FROM indexing_jobs')).toBe(0);
  expect(env.count("SELECT COUNT(*) AS n FROM oracle_fts WHERE content LIKE '%quiet note%'")).toBe(1);
  expect((await put([{ id: 'n2', type: 'memory', content: 'loud note' }])).jobs).toBe(1);
  expect(env.count('SELECT COUNT(*) AS n FROM indexing_jobs')).toBe(1);
});
