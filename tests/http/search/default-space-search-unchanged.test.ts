// #3383 regression guard: with a private space configured, the default space still finds its own keyword and vector hits.
import { expect, test } from 'bun:test';
import { search } from './_tenant-vector-fixture.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';

test('default space: keyword search finds its note and the vector leg stays available', async () => {
  const { status, body } = await search('library', 'q=wombat&limit=10');
  expect(status).toBe(200);
  expect(body).not.toHaveProperty('error');
  expect(body.results.map((r) => r.id)).toContain('lib-keyword');
  expect(body.vectorAvailable).toBe(true);
});
