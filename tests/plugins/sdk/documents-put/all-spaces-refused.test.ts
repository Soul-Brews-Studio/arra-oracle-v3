import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); (await import('@/plugins/sdk/documents-index.ts')).setHostIndexModels(() => ({})); });
afterAll(() => env.close());

test('documents.put under an all-spaces request throws before any write', async () => {
  const { createHost } = await import('@/plugins/sdk/host.ts');
  const put = createHost({ name: 'library', version: '1', dir: '/p', config: {}, host: { needs: ['documents.put'] } }).documents!.put!;
  await expect(env.allSpaces(() => put([{ id: 'b1', type: 'book', content: 'x' }]))).rejects.toThrow('refused under an all-spaces request');
  expect(env.count("SELECT COUNT(*) AS n FROM oracle_documents WHERE source_file LIKE 'plugin/%'")).toBe(0);
});
