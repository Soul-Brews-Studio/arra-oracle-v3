// The Feed's All tab asks GET /api/list?type=feed: every type except those whose content-type file says
// {"feed": {"all": false}} (a library of book passages must not flood it). Same answer for every space, one space, and
// the default tenant; `exclude_type` names types to drop on any list.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { ask, EVERYTHING, insert } from '@tests/_support/all-spaces-kit.ts';
import { ownerType } from '@tests/unit/content-types/_kit.ts';

const file = `${process.env.ORACLE_DATA_DIR}/content-types/book.json`;
beforeAll(() => {
  insert('book-self', 'default', 'ψ/library/a.md', Date.UTC(2026, 11, 22), 'book');
  insert('book-cedar', 'cedar', 'ψ/library/b.md', Date.UTC(2026, 11, 22), 'book');
  ownerType(process.env.ORACLE_DATA_DIR!, 'book', { key: 'book', extends: 'memory', feed: { all: false } });
});
afterAll(() => rmSync(file, { force: true }));
const types = (body: any) => new Set(body.results.map((r: any) => r.type));

test('type=feed under Everything leaves out all:false types; type=book and type=all still see them', async () => {
  const feed = await ask('/api/list?type=feed&limit=100', EVERYTHING);
  expect(types(feed.body).has('book')).toBe(false);
  expect(feed.body.total).toBe(18);
  expect((await ask('/api/list?type=all&limit=100', EVERYTHING)).body.total).toBe(20);
  expect((await ask('/api/list?type=book&limit=100', EVERYTHING)).body.total).toBe(2);
});

test('the default tenant, and one space of it, leave the books out too', async () => {
  const own = await ask('/api/list?type=feed&limit=100');
  expect(types(own.body).has('book')).toBe(false);
  expect(own.body.total).toBe(8);
  expect(types((await ask('/api/list?type=feed&space=self&limit=100')).body).has('book')).toBe(false);
  expect((await ask('/api/list?type=all&limit=100')).body.total).toBe(9);
});

test('exclude_type drops named types from any list', async () => {
  const body = (await ask('/api/list?exclude_type=book,retro&limit=100', EVERYTHING)).body;
  expect(types(body).has('book')).toBe(false);
  expect(body.total).toBe(18);
});
