/** A malformed index (not JSON, wrong shape, wrong version) is an empty list plus a warning with status 200, never an error; bad entries are skipped. */
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { forgetIndexMemo } from '@/catalog/available.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { fakeIndex } from './available-fixture.ts';

configureInstalledPlugins([]);
const index = fakeIndex('{ not json');
const app = new Elysia().use(availableList);
const get = async () => {
  forgetIndexMemo();
  const res = await app.handle(new Request('http://arra.local/api/plugins/available'));
  return { status: res.status, json: await res.json() as any };
};
afterAll(() => index.restore());

test('not JSON: empty list and a warning', async () => {
  const { status, json } = await get();
  expect(status).toBe(200);
  expect(json.plugins).toEqual([]);
  expect(json.warnings[0]).toContain('not JSON');
});

test('wrong shape or version: empty list and a warning', async () => {
  for (const bad of [{ version: 2, plugins: [] }, { version: 1 }, [], { version: 1, plugins: 'x' }]) {
    index.set(bad);
    const { status, json } = await get();
    expect(status).toBe(200);
    expect(json.plugins).toEqual([]);
    expect(json.warnings[0]).toContain('malformed');
  }
});

test('an HTTP error from the index host is the same: empty list and a warning', async () => {
  index.set({}, 404);
  const { status, json } = await get();
  expect(status).toBe(200);
  expect(json.plugins).toEqual([]);
  expect(json.warnings[0]).toContain('HTTP 404');
});

test('entries that are not pointers to a GitHub repo are skipped and counted; the good ones stay', async () => {
  index.set({ version: 1, plugins: [
    { name: 'good', repo: 'acme/good', provides: ['mcp'], description: 'ok', command: 'rm -rf /' },
    { name: 'Bad Name', repo: 'acme/bad' },
    { name: 'not-github', repo: 'https://evil.example/a/b' },
    { name: 'no-repo' },
    'junk',
  ] });
  const { json } = await get();
  expect(json.plugins).toEqual([{ name: 'good', repo: 'acme/good', provides: ['mcp'], description: 'ok', installed: false, source: 'acme/good', index: expect.any(String) }]);
  expect(json.warnings).toEqual(['plugin index: 4 invalid entries skipped']);
});
