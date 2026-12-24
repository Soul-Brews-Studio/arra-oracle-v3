// #3388: the one route whose BODY names a space is POST /api/indexer/vaults/ingest (`space`). The header gate does not
// see a body. The route refuses a space with no tenants row ("Unknown space") for an admin too; anybody else is refused before
// that by the rule for index runs (src/server/index-run-rule.ts) and does not learn which spaces exist.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const master = secret('master');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master });

test('POST /api/indexer/vaults/ingest with body.space unknown is refused and creates nothing', async () => {
  const res = await server.ask('POST', '/api/v1/indexer/vaults/ingest', {}, { projects: [], space: 'ghost-co' });
  expect(res.status, res.text).toBe(401);
  expect(res.json.error).not.toContain('Unknown');
  const admin = await server.ask('POST', '/api/v1/indexer/vaults/ingest', bearer(master), { projects: [], space: 'ghost-co' });
  expect(admin.status, admin.text).toBe(400);
  expect(admin.json.error).toContain('Unknown space: ghost-co');
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});

test('the same from a known space naming an unknown one in the body', async () => {
  server.addSpaceRow('row-co');
  const res = await server.ask('POST', '/api/v1/indexer/vaults/ingest', asSpace('row-co'), { projects: [], space: 'Ghost-Co' });
  expect(res.status, res.text).toBe(401);
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
