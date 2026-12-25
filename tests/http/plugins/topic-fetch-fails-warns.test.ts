/** A GitHub search that fails (rate limit, network) is never an error: the static index answers alone, plus a warning. */
import { afterAll, expect, test } from 'bun:test';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import availableList from '@/routes/plugins/available-list.ts';
import { Elysia } from 'elysia';
import { fakeIndex } from './available-fixture.ts';
import { fakeGithub } from './topic-fixture.ts';

const index = fakeIndex();
let mode: 'rate' | 'throw' = 'rate';
const github = fakeGithub(() => {
  if (mode === 'throw') throw new TypeError('connection refused');
  return Response.json({ message: 'API rate limit exceeded' }, { status: 403 });
});
const app = new Elysia().use(availableList);
const get = async () => { const res = await app.handle(new Request('http://arra.local/api/plugins/available')); return { status: res.status, json: await res.json() as any }; };
afterAll(() => { github.restore(); index.restore(); });

for (const [which, reason] of [['rate', 'rate limited'], ['throw', 'connection refused']] as const) {
  test(`${which === 'rate' ? 'a rate limit' : 'a network failure'}: 200, the index entries, and a warning`, async () => {
    configureInstalledPlugins([]);
    mode = which;
    github.flag(true);
    const { status, json } = await get();
    expect(status).toBe(200);
    expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['embed-ollama', 'solar-panels', 'notes-cli']);
    expect(json.warnings).toHaveLength(1);
    expect(json.warnings[0]).toContain('GitHub topic search unavailable');
    expect(json.warnings[0]).toContain(reason);
    expect(json.topic).toMatchObject({ from: 'none', count: 0 });
  });
}
