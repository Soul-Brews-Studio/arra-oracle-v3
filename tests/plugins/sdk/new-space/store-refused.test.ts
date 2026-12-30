// #3388: inside a request that may not create its space (src/middleware/space-create-context.ts) the plugin host stores
// nothing under that space: documents.put, documents.learn, documents.index and traces.put throw before any write, so
// the database never makes the space's row. Reads answer, and a store under another space is not refused.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
let refused: <T>(run: () => T) => T;
beforeAll(async () => {
  env = await openTraceEnv();
  (await import('@/plugins/sdk/documents-index.ts')).setHostIndexModels(() => ({}));
  const { withNewSpaceRefused } = await import('@/middleware/space-create-context.ts');
  refused = (run) => env.inTenant('ghost-co', () => withNewSpaceRefused('ghost-co', 'space "ghost-co" does not exist on this server', run));
});
afterAll(() => env.close());

const host = async () => (await import('@/plugins/sdk/host.ts')).createHost({ name: 'library', version: '1', dir: '/p', config: {}, host: { needs: ['documents', 'traces'] } });
const spaceRows = () => env.count("SELECT COUNT(*) AS n FROM tenants WHERE id = 'ghost-co'") + env.count("SELECT COUNT(*) AS n FROM oracle_documents WHERE tenant_id = 'ghost-co'")
  + env.count("SELECT COUNT(*) AS n FROM trace_log WHERE tenant_id = 'ghost-co'");

test('documents.put throws and stores nothing', async () => {
  const { documents } = await host();
  await expect(refused(() => documents!.put!([{ id: 'b1', type: 'book', content: 'x' }]))).rejects.toThrow('host.documents.put is refused: space "ghost-co" does not exist');
  expect(spaceRows()).toBe(0);
});

test('documents.learn throws and stores nothing', async () => {
  const { documents } = await host();
  await expect(refused(() => documents!.learn!({ pattern: 'a first note' } as never))).rejects.toThrow('host.documents.learn is refused: space "ghost-co" does not exist');
  expect(spaceRows()).toBe(0);
});

test('documents.index throws and stores nothing', async () => {
  const { documents } = await host();
  await expect(refused(() => documents!.index!('ψ/memory/learnings/a.md'))).rejects.toThrow('host.documents.index is refused: space "ghost-co" does not exist');
  expect(spaceRows()).toBe(0);
});

test('traces.put throws and stores nothing', async () => {
  const { traces } = await host();
  await expect(refused(() => traces!.put!([{ sessionId: 'a1', query: 'x' }]))).rejects.toThrow('host.traces.put is refused: space "ghost-co" does not exist');
  expect(spaceRows()).toBe(0);
});

test('a read answers inside the mark', async () => {
  const { documents } = await host();
  expect(((await refused(() => documents!.list!({ limit: 5 }))) as { documents: unknown[] }).documents).toEqual([]);
});

test('with no mark the same put stores, and the mark of another space refuses nothing', async () => {
  const { documents } = await host();
  const { withNewSpaceRefused } = await import('@/middleware/space-create-context.ts');
  const put = await env.inTenant('cedar', () => withNewSpaceRefused('ghost-co', 'no', () => documents!.put!([{ id: 'b2', type: 'book', content: 'x' }], { vectors: false })));
  expect(put.ids.length).toBe(1);
  expect(env.count("SELECT COUNT(*) AS n FROM oracle_documents WHERE tenant_id = 'cedar'")).toBe(1);
});
