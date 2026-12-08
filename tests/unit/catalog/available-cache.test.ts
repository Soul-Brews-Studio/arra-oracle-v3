/** The plugin index is fetched once an hour: a cache hit makes no request, an expired copy makes one, and a different URL does not reuse the copy. */
import { afterAll, expect, test } from 'bun:test';
import { INDEX_TTL_MS, forgetIndexMemo, loadIndex } from '@/catalog/available.ts';
import { fakeIndex } from '@tests/http/plugins/available-fixture.ts';

const index = fakeIndex();
const src = (url: string) => ({ name: 'fake', url });
afterAll(() => index.restore());

test('one fetch for many reads inside the hour; none on a cache hit', async () => {
  const t0 = Date.now();
  expect((await loadIndex(src(index.url), { now: t0 })).from).toBe('network');
  for (const later of [1, 1000, INDEX_TTL_MS - 1]) {
    const hit = await loadIndex(src(index.url), { now: t0 + later });
    expect(hit.from).toBe('cache');
    expect(hit.entries).toHaveLength(3);
  }
  expect(index.hits.count).toBe(1);
});

test('after an hour the index is fetched again', async () => {
  const before = index.hits.count;
  const t1 = Date.now() + INDEX_TTL_MS + 1000;
  expect((await loadIndex(src(index.url), { now: t1 })).from).toBe('network');
  expect(index.hits.count).toBe(before + 1);
  expect((await loadIndex(src(index.url), { now: t1 + 5 })).from).toBe('cache');
  expect(index.hits.count).toBe(before + 1);
});

test('a copy fetched from another URL is not reused', async () => {
  const other = fakeIndex({ version: 1, plugins: [{ name: 'only-here', repo: 'acme/only-here' }] });
  forgetIndexMemo();
  const result = await loadIndex(src(other.url));
  expect(result.entries.map((e) => e.name)).toEqual(['only-here']);
  other.restore();
});

test('a failed fetch is not retried for a minute', async () => {
  const gone = fakeIndex();
  gone.down();
  forgetIndexMemo();
  await loadIndex(src(gone.url), { now: 1_000_000 });
  const second = await loadIndex(src(gone.url), { now: 1_000_000 + 30_000 });
  expect(second.from).toBe('none');
  expect(second.warnings[0]).toContain('just failed');
  gone.restore();
});
