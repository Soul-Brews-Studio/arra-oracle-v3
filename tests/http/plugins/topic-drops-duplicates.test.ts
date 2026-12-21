/** A topic hit the static index already lists (same name, or same repo under another name) is dropped: the index entry wins. */
import { afterAll, expect, test } from 'bun:test';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { Elysia } from 'elysia';
import { fakeIndex } from './available-fixture.ts';
import { fakeGithub, repo, searchReply } from './topic-fixture.ts';

const index = fakeIndex();
const github = fakeGithub(searchReply({
  'arra-plugin': [repo('someone/solar-panels', ['arra-plugin'], 'a fork'), repo('acme/arra-notes', ['arra-plugin'], 'same repo'), repo('octo/fresh', ['arra-plugin'])],
  'arra-embedder': [repo('acme/arra-embed-ollama', ['arra-embedder'])],
}));
const app = new Elysia().use(availableList);
afterAll(() => { github.restore(); index.restore(); });

test('only the topic repo no index lists is added; the index rows are unchanged', async () => {
  configureInstalledPlugins([]);
  github.flag(true);
  const json = await (await app.handle(new Request('http://arra.local/api/plugins/available'))).json() as any;
  const rows = json.plugins.map((p: { name: string; repo: string; index: string }) => [p.name, p.repo, p.index === 'topic']);
  expect(rows).toEqual([
    ['embed-ollama', 'acme/arra-embed-ollama', false],
    ['solar-panels', 'acme/arra-solar', false],
    ['notes-cli', 'acme/arra-notes', false],
    ['fresh', 'octo/fresh', true],
  ]);
  expect(json.listed).toBe(4);
});
