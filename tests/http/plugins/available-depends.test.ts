/** An index entry may carry `depends` (names or { name: range }); GET /api/plugins/available passes it on, an unreadable one skips the entry (#3162). */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { parseIndexEntries } from '@/catalog/index-parse.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { Elysia } from 'elysia';
import { fakeIndex } from './available-fixture.ts';

const row = (name: string, more: Record<string, unknown> = {}) => ({ name, repo: `acme/${name}`, provides: ['api'], description: `${name} plugin`, ...more });
const index = fakeIndex({ version: 1, plugins: [
  row('plain'),
  row('names-only', { depends: ['plain'] }),
  row('with-ranges', { depends: ['plain', { 'names-only': '>=26.12.8' }, 'viz-data'] }),
  row('bad-range', { depends: { plain: 'soon' } }),
  row('bad-name', { depends: ['Not A Name'] }),
] });
const app = new Elysia().use(availableList);
beforeEach(() => configureInstalledPlugins([]));
afterAll(() => index.restore());

test('depends and dependRanges are on the row; an entry without depends has neither', async () => {
  const json = await (await app.handle(new Request('http://arra.local/api/plugins/available'))).json() as { plugins: any[]; warnings: string[] };
  const by = Object.fromEntries(json.plugins.map((p) => [p.name, p]));
  expect(json.warnings).toEqual(['plugin index: 2 invalid entries skipped']); // said on the fetch, kept for an hour after
  expect(by.plain).not.toHaveProperty('depends');
  expect(by.plain).not.toHaveProperty('dependRanges');
  expect(by['names-only'].depends).toEqual(['plain']);
  expect(by['with-ranges']).toMatchObject({ depends: ['plain', 'names-only', 'viz-data'], dependRanges: { 'names-only': '>=26.12.8' } });
});

test('an entry whose depends cannot be read is skipped, never half-read', async () => {
  const json = await (await app.handle(new Request('http://arra.local/api/plugins/available'))).json() as { plugins: any[]; warnings: string[] };
  expect(json.plugins.map((p) => p.name)).toEqual(['plain', 'names-only', 'with-ranges']);
});

test('the copy kept on disk (names and ranges apart) reads back the same', () => {
  const first = parseIndexEntries({ version: 1, plugins: [row('with-ranges', { depends: ['plain', { 'names-only': '>=26.12.8' }] })] })!;
  const again = parseIndexEntries({ version: 1, plugins: first.entries })!;
  expect(again.entries).toEqual(first.entries);
  expect(again.entries[0].dependRanges).toEqual({ 'names-only': '>=26.12.8' });
});
