// With no credential configured, the person at this machine is the admin (#3432): a local call may give a tier its tool.
import { expect, test } from 'bun:test';
import { tierServer, tool } from '@tests/_support/tier-gate-kit.ts';

const { send } = await tierServer();

test('open local mode saves a tool; a relayed caller is refused', async () => {
  expect((await send('PATCH', '/api/v1/tiers/mine', {}, tool('mine'))).status).toBe(200);
  expect((await send('PATCH', '/api/v1/tiers/theirs', { 'x-forwarded-for': '100.64.0.9' }, tool('theirs'))).status).toBe(401);
});
