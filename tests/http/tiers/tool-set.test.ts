// PATCH and PUT of the tier list (#3432) refuse a bad `tool` with the reason; a good one is saved and null removes it.
import { afterAll, expect, test } from 'bun:test';
import { dbMod, decisionTier, defaultTiers, httpApp, restoreEnv } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);
const handler = await httpApp();
const send = async (method: string, route: string, body: unknown) => {
  const res = await handler(new Request(`http://local${route}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as any };
};
const toolOf = async () => ((await (await handler(new Request('http://local/api/tiers'))).json()) as any).tiers.find((t: any) => t.key === 'decision')?.tool;

test('a collision is refused and nothing saved; a good tool survives other edits; null removes it', async () => {
  for (const [method, route, body] of [
    ['PATCH', '/api/tiers/retro', { tool: { verb: 'learn', description: 'x' } }],
    ['PUT', '/api/tiers', { tiers: defaultTiers().map((t) => (t.key === 'retro' ? { ...t, tool: { verb: 'remember', description: 'x' } } : t)) }],
    ['PATCH', '/api/tiers/decision', { label: 'D', tool: { verb: 'recap', description: 'x' } }],
  ] as const) {
    const res = await send(method, route, body);
    expect([res.status, res.body.errors[0]]).toEqual([400, expect.stringContaining('tool.verb')]);
  }
  expect(dbMod.getSetting('memory.tiers')).toBeNull();
  const { key, ...fields } = decisionTier;
  expect((await send('PATCH', `/api/tiers/${key}`, fields)).status).toBe(200);
  expect((await send('PATCH', `/api/tiers/${key}`, { label: 'Decided' })).status).toBe(200);
  expect(await toolOf()).toEqual(decisionTier.tool);
  expect((await send('PATCH', `/api/tiers/${key}`, { tool: null })).status).toBe(200);
  expect(await toolOf()).toBeUndefined();
});
