/** Source resolution: a broken plugin-indexes.json is a warning and the default; duplicate names get a suffix; duplicate URLs are listed once. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_PLUGIN_INDEX, pluginIndexSources, redactUrl } from '@/catalog/index-sources.ts';

const dir = mkdtempSync(join(tmpdir(), 'arra-index-sources-'));
const before = { index: process.env.ORACLE_PLUGIN_INDEX, data: process.env.ORACLE_DATA_DIR };
process.env.ORACLE_DATA_DIR = dir;
beforeEach(() => { delete process.env.ORACLE_PLUGIN_INDEX; rmSync(join(dir, 'plugin-indexes.json'), { force: true }); });
afterAll(() => {
  if (before.index === undefined) delete process.env.ORACLE_PLUGIN_INDEX; else process.env.ORACLE_PLUGIN_INDEX = before.index;
  if (before.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = before.data;
  rmSync(dir, { recursive: true, force: true });
});
const write = (content: string) => writeFileSync(join(dir, 'plugin-indexes.json'), content);

test('a file that is not JSON is ignored with a warning; the default answers', () => {
  write('{ nope');
  const { sources, warnings } = pluginIndexSources();
  expect(sources).toEqual([{ name: 'default', url: DEFAULT_PLUGIN_INDEX, origin: 'default' }]);
  expect(warnings[0]).toContain('plugin-indexes.json ignored');
});

test('an entry with no url is skipped with a warning; the others stay', () => {
  write(JSON.stringify({ indexes: [{ name: 'x' }, { name: 'ok', url: 'https://a.example/i.json' }], includeDefault: false }));
  const { sources, warnings } = pluginIndexSources();
  expect(sources).toEqual([{ name: 'ok', url: 'https://a.example/i.json', origin: 'file' }]);
  expect(warnings).toEqual(['plugin-indexes.json: entry 1 has no url; skipped']);
});

test('two sources with one name get -2; one URL twice is listed once', () => {
  process.env.ORACLE_PLUGIN_INDEX = 'https://a.example/x.json https://a.example/y.json https://a.example/x.json';
  expect(pluginIndexSources().sources.map((s) => s.name)).toEqual(['a.example', 'a.example-2']);
});

test('redactUrl drops credentials, query and fragment', () => {
  expect(redactUrl('https://user:pw@h.example/p/i.json?token=abc#frag')).toBe('https://h.example/p/i.json');
});
