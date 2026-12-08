/** Concurrent first reads of the plugin index share one fetch. */
import { afterAll, expect, test } from 'bun:test';
import { loadIndex } from '@/catalog/available.ts';
import { fakeIndex } from '@tests/http/plugins/available-fixture.ts';

const index = fakeIndex();
afterAll(() => index.restore());

test('three callers at once, one request', async () => {
  const results = await Promise.all([loadIndex({ name: 'fake', url: index.url }), loadIndex({ name: 'fake', url: index.url }), loadIndex({ name: 'fake', url: index.url })]);
  expect(results.every((r) => r.entries.length === 3)).toBe(true);
  expect(index.hits.count).toBe(1);
});
