// #3388, fail closed: when the list of spaces cannot be read in full, a non-admin write under a named space is refused,
// even a space that has a row. An unparseable ORACLE_TENANT_API_KEYS reaches the gate (403); an unparseable
// ORACLE_TENANT_TOKENS is refused one layer earlier by the tenant check (400).
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
server.addSpaceRow('row-co');

test('unparseable ORACLE_TENANT_API_KEYS: a non-admin write under a named space is 403', async () => {
  const undo = setEnv({ ORACLE_TENANT_API_KEYS: '{not json' });
  try {
    for (const id of ['row-co', 'ghost-co']) {
      const res = await server.learn(asSpace(id));
      expect([id, res.status]).toEqual([id, 403]);
      expect(res.json.error).toContain('could not be read');
    }
    expect(server.rows('ghost-co')).toEqual([0, 0]);
    expect(server.rows('row-co')).toEqual([1, 0]);
  } finally { undo(); }
});

test('unparseable ORACLE_TENANT_TOKENS: a non-admin write under a named space is refused', async () => {
  const undo = setEnv({ ORACLE_TENANT_TOKENS: '{not json' });
  try {
    for (const id of ['row-co', 'ghost-co']) {
      const res = await server.learn(asSpace(id));
      expect([400, 403]).toContain(res.status);
    }
    expect(server.rows('ghost-co')).toEqual([0, 0]);
    expect(server.rows('row-co')).toEqual([1, 0]);
  } finally { undo(); }
});

test('with the config readable again the space with a row writes', async () => {
  expect((await server.learn(asSpace('row-co'))).status).toBe(200);
});
