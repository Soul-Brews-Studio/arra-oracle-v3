// host.documents.put: a document's stored source_file is always the plugin's own `plugin/<name>/<id>`. A `sourceFile`
// field a caller adds, whatever it names, is not read: the document is stored, and no file is written for it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => { env.close(); });

test('a put that names a sourceFile outside ψ/memory stores the document under the plugin\'s own source_file', async () => {
  const { createHost } = await import('@/plugins/sdk/host.ts');
  const put = createHost({ name: 'relic', version: '1', dir: '/p', config: {}, host: { needs: ['documents.put'] } }).documents!.put!;
  const docs = [
    { id: 's1', type: 'memory', content: 'a session note', sourceFile: 'sessions/2026/s1.jsonl' },
    { id: 's2', type: 'memory', content: 'a second session note', sourceFile: '/abs/elsewhere/s2.md', project: 'github.com/owner/repo' },
  ];
  const res = await put(docs as never, { vectors: false });
  expect(res).toMatchObject({ ids: ['plugin_relic_s1', 'plugin_relic_s2'], errors: [] });
  expect(env.all("SELECT id, source_file, project, created_by FROM oracle_documents WHERE id LIKE 'plugin_relic_%' ORDER BY id")).toEqual([
    { id: 'plugin_relic_s1', source_file: 'plugin/relic/s1', project: null, created_by: 'plugin:relic' },
    { id: 'plugin_relic_s2', source_file: 'plugin/relic/s2', project: 'github.com/owner/repo', created_by: 'plugin:relic' },
  ]);
});
