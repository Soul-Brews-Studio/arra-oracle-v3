/** With another space holding documents the rebuild upserts: other spaces' vectors survive (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { cleanup, runWith, seed, spyStore, vec } from './index-rebuild-kit.ts';

afterAll(cleanup);

test('upsert strategy, collection not dropped, stale copy of a default id replaced', async () => {
  seed('d1', 'default'); seed('a1', 'acme');
  const spy = spyStore([vec('a1', 'acme'), vec('d1', 'default')]);
  const job = await runWith(spy);
  expect(job.strategy).toBe('upsert');
  expect(spy.calls).not.toContain('deleteCollection');
  expect(spy.docs.map((d) => d.id).sort()).toEqual(['a1', 'd1']);
  expect(spy.docs.find((d) => d.id === 'd1')!.document).toBe('note d1');
});
