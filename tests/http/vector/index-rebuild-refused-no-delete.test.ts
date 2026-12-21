/** A store that cannot delete in place is refused while another space holds documents (#3374). */
import { afterAll, expect, test } from 'bun:test';
import { cleanup, runWith, seed, spyStore, vec } from './index-rebuild-kit.ts';

afterAll(cleanup);

test('error job, the other space\'s vectors untouched', async () => {
  seed('d1', 'default'); seed('a1', 'acme');
  const spy = spyStore([vec('a1', 'acme')], false);
  const job = await runWith(spy);
  expect(job.status).toBe('error');
  expect(job.error).toContain('cannot update in place');
  expect(spy.calls).toEqual([]);
  expect(spy.docs.map((d) => d.id)).toEqual(['a1']);
});
