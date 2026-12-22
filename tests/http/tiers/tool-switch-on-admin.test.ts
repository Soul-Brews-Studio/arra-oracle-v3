// Switching a tier with a tool back ON publishes that tool to every space's agents (#3432): a store admin's act, as adding it is.
import { expect, test } from 'bun:test';
import { MASTER, tierServer } from '@tests/_support/tier-gate-kit.ts';

const { send } = await tierServer({ ORACLE_MCP_HTTP_TOKEN: MASTER });
const master = { authorization: `Bearer ${MASTER}` };
const enabledOf = async (key: string) => (await send('GET', '/api/v1/tiers', master)).body.tiers.find((t: any) => t.key === key).enabled;

test('a non-admin may switch a tool tier off, not on again, by PATCH or PUT', async () => {
  expect((await send('PATCH', '/api/v1/tiers/memory', {}, { enabled: false })).status).toBe(200);
  expect((await send('PATCH', '/api/v1/tiers/memory', {}, { enabled: true })).status).toBe(401);
  const { tiers } = (await send('GET', '/api/v1/tiers', master)).body;
  expect((await send('PUT', '/api/v1/tiers', {}, { tiers: tiers.map((t: any) => ({ ...t, enabled: true })) })).status).toBe(401);
  expect(await enabledOf('memory')).toBe(false);
  expect((await send('PATCH', '/api/v1/tiers/memory', master, { enabled: true })).status).toBe(200);
  expect(await enabledOf('memory')).toBe(true);
});

test('a tier without a tool keeps its rule: anyone may switch it back on', async () => {
  for (const enabled of [false, true]) expect((await send('PATCH', '/api/v1/tiers/retro', {}, { enabled })).status).toBe(200);
});
