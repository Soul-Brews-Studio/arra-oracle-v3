import { afterAll, beforeAll, expect, test } from 'bun:test';
import { tierHarness } from '@tests/http/tiers/_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
beforeAll(async () => { h = await tierHarness('ct-mcp'); });
afterAll(() => h.restore());

test('oracle_type_list and oracle_type_get answer what the routes answer', async () => {
  const { handleTypeGet, handleTypeList } = await import('@/tools/content-types.ts');
  const list = JSON.parse((await handleTypeList()).content[0].text);
  expect(list.types.map((t: { key: string }) => t.key)).toEqual(['memory', 'learning', 'retro', 'principle', 'decision']);
  const one = JSON.parse((await handleTypeGet({ key: 'decision' })).content[0].text);
  expect(one.fields.filter((f: { inherited: boolean }) => !f.inherited).map((f: { name: string }) => f.name)).toEqual(['decided_by', 'status', 'replaces']);
  const missing = await handleTypeGet({ key: 'nope' });
  expect(missing.isError).toBe(true);
  expect((await handleTypeGet({})).isError).toBe(true);
});

test('both tools are in the manifest, the knowledge group and the REST map, and the routes they call exist', async () => {
  const { mcpTools } = await import('@/tools/mcp-manifest.ts');
  const { mcpRestMap } = await import('@/tools/mcp-rest-map.ts');
  const { TOOL_GROUPS } = await import('@/config/tool-groups-core.ts');
  const { ROUTES } = await import('@/routes/content-types/routes.gen.ts');
  const specs = ROUTES.map((r) => r.spec);
  for (const [name, spec] of [['oracle_type_list', 'GET /api/content-types'], ['oracle_type_get', 'GET /api/content-types/:key']] as const) {
    expect(mcpTools.find((t) => t.name === name)).toMatchObject({ group: 'knowledge', readOnly: true });
    expect(TOOL_GROUPS.knowledge as readonly string[]).toContain(name);
    expect(mcpRestMap.find((e) => e.name === name)).toMatchObject({ remoteable: true, method: 'GET' });
    expect(specs).toContain(spec);
  }
});
