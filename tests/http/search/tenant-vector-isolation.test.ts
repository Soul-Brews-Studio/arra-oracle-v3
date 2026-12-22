// The hard requirement: another space's note never answers a tenant, however much closer the store ranks it.
import { expect, test } from 'bun:test';
import { control, search } from './_tenant-vector-fixture.ts';

for (const mode of ['hybrid', 'vector', 'fts']) {
  test(`mode=${mode}: only the library's own ids come back (60 closer notes of another space are dropped)`, async () => {
    const { body } = await search('library', `q=wombat&mode=${mode}&limit=5`);
    const ids = body.results.map((r) => r.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => id.startsWith('other'))).toEqual([]);
  });
}

test('the store is asked wide enough to get past the 60 nearest hits, which belong to another space', async () => {
  control.asked.length = 0;
  const { body } = await search('library', 'q=wombat&mode=vector&limit=5');
  expect(body.results.map((r) => r.id)).toContain('lib-meaning');
  expect(Math.max(...control.asked)).toBeGreaterThan(60);
});

test('the other space sees its own notes and not the library\'s', async () => {
  const { body } = await search('other', 'q=wombat&mode=vector&limit=5');
  const ids = body.results.map((r) => r.id);
  expect(ids.length).toBe(5);
  expect(ids.filter((id) => id.startsWith('lib-'))).toEqual([]);
});
