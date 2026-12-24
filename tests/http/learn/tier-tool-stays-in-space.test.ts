// A remembered note stays in its space (#3432): default, another space and Everything for a non-owner do not get it.
import { afterAll, expect, test } from 'bun:test';
import { httpApp, parse, remember, restoreEnv } from '@tests/_support/tier-tool-kit.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
afterAll(() => { delete process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_TENANT_TOKENS; restoreEnv(); });
const handler = await httpApp();
const ask = async (route: string, headers: Record<string, string> = {}) => {
  const res = await handler(new Request(`http://local${route}`, { headers }));
  return { status: res.status, text: await res.text() };
};
const places = ['/api/search?q=bandicoot&mode=fts', '/api/search?q=bandicoot&mode=fts&tier=memory', '/api/tiers/memory/docs'];

test('only the space that saved it finds it, in search and in the tier list', async () => {
  const { id } = parse(await remember({ text: 'the bandicoot digs small holes', said_by: 'ann' }, 'blue'));
  for (const route of places) {
    expect([route, (await ask(route, { 'X-Oracle-Tenant': 'blue' })).text.includes(id)]).toEqual([route, true]);
    for (const other of [{}, { 'X-Oracle-Tenant': 'cedar' }]) expect([route, (await ask(route, other)).text.includes(id)]).toEqual([route, false]);
  }
});

test('a private space is outside Everything, and Everything is refused to a caller without every space\'s token', async () => {
  const hidden = parse(await remember({ text: 'the bandicoot hides a second burrow', said_by: 'ann' }, 'relic'));
  expect((await ask(places[0], { 'X-Oracle-Tenant': '*' })).text).not.toContain(hidden.id);
  process.env.ORACLE_TENANT_TOKENS = `blue=${'b'.repeat(24)}`;
  const everything = await ask(places[0], { 'X-Oracle-Tenant': '*' });
  expect(everything.status).toBe(403);
  expect(everything.text).not.toContain('burrow');
});
