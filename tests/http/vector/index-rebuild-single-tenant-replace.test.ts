/** With no other space the rebuild is unchanged: the collection is replaced (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { cleanup, runWith, seed, spyStore, vec } from './index-rebuild-kit.ts';

afterAll(cleanup);

test('delete-add strategy, junk gone', async () => {
  seed('d1', 'default');
  const spy = spyStore([vec('junk', 'default')]);
  const job = await runWith(spy);
  expect(job.strategy).toBe('delete-add');
  expect(spy.docs.map((d) => d.id)).toEqual(['d1']);
});
