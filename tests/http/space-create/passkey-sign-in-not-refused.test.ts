// #3388: the two passkey sign-in POSTs store nothing under a space (a challenge in memory, a cookie), so under the id of
// a space this server does not know they are answered by their routes, not by the gate. Enrolment stays refused.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
const ghost = asSpace('ghost-co');
const gateText = 'does not exist on this server';

test('POST passkey login options and verify are not the gate\'s 403', async () => {
  for (const path of ['/api/v1/auth/passkey/login/options', '/api/v1/auth/passkey/login/verify']) {
    const res = await server.ask('POST', path, ghost, {});
    expect(res.text, path).not.toContain(gateText);
  }
});

test('passkey enrolment under an unknown space is still 403', async () => {
  const res = await server.ask('POST', '/api/v1/auth/passkey/register/options', ghost, {});
  expect(res.status, res.text).toBe(403);
  expect(res.text).toContain(gateText);
});

test('no space was made', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
