/** A no-header vector index run loads the default space's documents only (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { cleanup, runWith, seed, spyStore } from './index-rebuild-kit.ts';

afterAll(cleanup);

test('the rebuilt documents are the default space only', async () => {
  seed('d1', 'default'); seed('a1', 'acme'); seed('r1', 'relic');
  const spy = spyStore([]);
  const job = await runWith(spy);
  expect(job.status).toBe('completed');
  expect(spy.docs.map((d) => d.id)).toEqual(['d1']);
});
