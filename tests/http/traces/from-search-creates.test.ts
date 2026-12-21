// POST /api/traces/from-search writes one trace of the hits and answers 201 with its id.
import { afterAll, expect, test } from 'bun:test';
import { call, cleanup, postFromSearch } from './_from-search-kit.ts';

afterAll(cleanup);

test('a query with id-bearing hits makes a trace', async () => {
  const saved = await postFromSearch({ query: 'nothing deleted', results: [
    { id: 'learning_a', type: 'learning', source_file: 'ψ/memory/learnings/a.md', content: '# A\nbody', score: 0.9 },
    { id: 'retro_b', type: 'retro', source_file: 'ψ/memory/retrospectives/b.md', content: 'B' },
  ] });
  expect(saved.status).toBe(201);
  expect(saved.json?.trace_id).toBeString();
  expect(saved.json?.file_count).toBe(2);
  const read = await call(`/api/traces/${saved.json!.trace_id}`);
  expect(read.status).toBe(200);
  expect(read.json?.query).toBe('nothing deleted');
});
