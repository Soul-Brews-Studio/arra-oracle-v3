/** The default index is a raw GitHub file in Soul-Brews-Studio/arra-plugins; ORACLE_PLUGIN_INDEX replaces it, and a non-http URL is refused as a warning. */
import { afterAll, expect, test } from 'bun:test';
import { DEFAULT_PLUGIN_INDEX, forgetIndexMemo, loadIndex, pluginIndexSources } from '@/catalog/available.ts';
import { fakeIndex } from './available-fixture.ts';

const index = fakeIndex();
afterAll(() => index.restore());

test('the default names the arra-plugins repo; the env var wins', () => {
  expect(DEFAULT_PLUGIN_INDEX).toStartWith('https://raw.githubusercontent.com/Soul-Brews-Studio/arra-plugins/');
  expect(pluginIndexSources().sources.map((s) => s.url)).toEqual([index.url]);
  delete process.env.ORACLE_PLUGIN_INDEX;
  expect(pluginIndexSources().sources).toEqual([{ name: 'default', url: DEFAULT_PLUGIN_INDEX, origin: 'default' }]);
  process.env.ORACLE_PLUGIN_INDEX = index.url;
});

test('a file: URL is not fetched; it is an empty list with a warning', async () => {
  process.env.ORACLE_PLUGIN_INDEX = 'file:///etc/passwd';
  forgetIndexMemo();
  const result = await loadIndex(pluginIndexSources().sources[0]!);
  expect(result.entries).toEqual([]);
  expect(result.warnings[0]).toContain('http(s) URL');
  process.env.ORACLE_PLUGIN_INDEX = index.url;
});
