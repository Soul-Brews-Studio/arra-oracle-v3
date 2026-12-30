/** Topic search is off by default: without ORACLE_PLUGIN_TOPIC_SEARCH=1 the available answer makes no GitHub request and has no `topic` field. */
import { afterAll, expect, test } from 'bun:test';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { Elysia } from 'elysia';
import { fakeIndex } from './available-fixture.ts';
import { fakeGithub, repo, searchReply } from './topic-fixture.ts';

const index = fakeIndex();
const github = fakeGithub(searchReply({ 'arra-plugin': [repo('octo/arra-weather', ['arra-plugin'])] }));
const app = new Elysia().use(availableList);
afterAll(() => { github.restore(); index.restore(); });

test('flag unset: only the static index answers and GitHub is never asked', async () => {
  configureInstalledPlugins([]);
  github.flag(false);
  const json = await (await app.handle(new Request('http://arra.local/api/plugins/available'))).json() as any;
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['embed-ollama', 'solar-panels', 'notes-cli']);
  expect(json.topic).toBeUndefined();
  expect(github.calls).toHaveLength(0);
});
