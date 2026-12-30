/**
 * #3369: the linked chain, the family and the found-document ids are asked AFTER the trace, of the trace's own space.
 * Asked alongside it with no tenant, under Everything they read the default space and came back empty.
 */
import { afterEach, expect, test } from 'bun:test';
import { fakeServer, trace } from './kit';
import { loadExtras } from '../detail';

let server: ReturnType<typeof fakeServer> | null = null;
afterEach(() => server?.restore());

test('every extra read names the trace tenant, and the answers land', async () => {
  server = fakeServer({
    'GET /api/traces/t/linked-chain': [200, { chain: [trace('p0'), trace('t')], position: 1 }],
    'GET /api/traces/t/doc-ids': [200, { ids: { 'a.md': 'learning_a' } }],
    'GET /api/traces/up': [200, trace('up', { query: 'the parent' })],
    'GET /api/traces/c1': [200, trace('c1', { query: 'child one' })],
  });
  const x = await loadExtras(trace('t', { tenant: 'cedar', parentTraceId: 'up', childTraceIds: ['c1', 'c2'] }));
  expect(server.asked.length).toBe(5);
  expect(server.asked.every((a) => a.tenant === 'cedar')).toBe(true);
  expect(x.position).toBe(1);
  expect(x.docIds).toEqual({ 'a.md': 'learning_a' });
  expect(x.family).toEqual({ parent: { traceId: 'up', query: 'the parent' }, children: [{ traceId: 'c1', query: 'child one' }, { traceId: 'c2', query: '' }] });
});

test('no tenant on the trace (one space): no header of its own', async () => {
  server = fakeServer({});
  const x = await loadExtras(trace('t'));
  expect(server.asked.every((a) => a.tenant === null)).toBe(true);
  expect(x.chain).toEqual([]);
  expect(x.docIds).toEqual({});
});
