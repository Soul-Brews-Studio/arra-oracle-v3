/** With ORACLE_PLUGIN_TOPIC_SEARCH=1, repos tagged arra-plugin / arra-embedder join the available answer after the static index, marked index "topic", installable from their repo. */
import { afterAll, expect, test } from 'bun:test';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { Elysia } from 'elysia';
import { fakeIndex } from './available-fixture.ts';
import { fakeGithub, repo, searchReply } from './topic-fixture.ts';

const index = fakeIndex();
const github = fakeGithub(searchReply({
  'arra-plugin': [repo('octo/Arra-Weather', ['arra-plugin'], 'Weather page')],
  'arra-embedder': [repo('octo/embed-tiny', ['arra-plugin', 'arra-embedder'], 'Tiny embedder')],
}));
const app = new Elysia().use(availableList);
afterAll(() => { github.restore(); index.restore(); });

test('topic hits follow the index entries, each with index "topic" and the repo as install source', async () => {
  configureInstalledPlugins([]);
  github.flag(true);
  process.env.GITHUB_TOKEN = 'test-token-value';
  const json = await (await app.handle(new Request('http://arra.local/api/plugins/available'))).json() as any;
  expect(json.plugins.map((p: { name: string; index: string }) => p.name)).toEqual(['embed-ollama', 'solar-panels', 'notes-cli', 'arra-weather', 'embed-tiny']);
  expect(json.plugins.slice(3)).toEqual([
    { name: 'arra-weather', repo: 'octo/Arra-Weather', provides: [], description: 'Weather page', installed: false, source: 'octo/Arra-Weather', index: 'topic' },
    { name: 'embed-tiny', repo: 'octo/embed-tiny', provides: ['embedder'], description: 'Tiny embedder', installed: false, source: 'octo/embed-tiny', index: 'topic' },
  ]);
  expect(json.topic).toMatchObject({ from: 'network', count: 2 });
  expect(json.warnings).toEqual([]);
  expect(github.calls.map((c) => new URL(c.url).searchParams.get('q'))).toEqual(['topic:arra-plugin', 'topic:arra-embedder']);
  expect(github.calls.every((c) => c.auth === 'Bearer test-token-value')).toBe(true);
});
