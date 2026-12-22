// `space=` and asOf narrow `matched` as they narrow the answer, and an all-spaces `space=` counts every page's rows (#3466).
import { expect, test } from 'bun:test';
import { put, rawHttp, sqlite } from '@tests/_support/thai-words-kit.ts';

sqlite.transaction(() => {
  for (const space of ['default', 'home']) {
    for (let i = 0; i < 5; i++) put(`own${i}`, { text: 'sorrel', validTime: 1000 }, space);
    for (let i = 0; i < 3; i++) put(`early${i}`, { text: 'sorrel', validTime: 1000, origin: 'hub:alpha' }, space);
    for (let i = 0; i < 2; i++) put(`late${i}`, { text: 'sorrel', validTime: 5000, origin: 'hub:alpha' }, space);
  }
  // past the best 200 of all spaces: own notes are the stronger matches, the hub's come after them
  for (let i = 0; i < 260; i++) put(`many${i}`, { text: 'bistort', validTime: 1000 });
  for (let i = 0; i < 120; i++) put(`far${i}`, { text: `bistort ${'fern '.repeat(30)}`, validTime: 1000, origin: 'hub:alpha' });
})();

for (const space of [undefined, 'home']) {
  test.each([
    [{}, 10], [{ space: 'self' }, 5], [{ space: 'hub:alpha' }, 5], [{ space: 'hub:none' }, 0],
    [{ asOf: 500 }, 0], [{ asOf: 2000 }, 8], [{ asOf: 2000, space: 'hub:alpha' }, 3],
  ] as Array<[Record<string, string | number>, number]>)(`space ${space}: %o matched %d`, async (params, count) => {
    for (const mode of ['fts', 'hybrid']) {
      const body = await rawHttp('sorrel', { mode, ...params }, space);
      expect([body.total, body.matched]).toEqual([count, count]);
    }
  });
}

test.each(['relevance', 'newest'])('all spaces with space=, sort=%s: total is the rows of a full walk', async (sort) => {
  const totals = new Set<number>(), ids = new Set<string>();
  for (let offset = 0; offset <= 200; offset += 50) {
    const page = await rawHttp('bistort', { space: 'hub:alpha', sort, limit: 50, offset }, '*');
    totals.add(page.total);
    for (const row of page.results) ids.add(row.id);
  }
  expect(ids.size).toBe(120);
  expect([...totals]).toEqual([120]);
});
