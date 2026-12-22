// #3388: the one route whose BODY names a space is POST /api/indexer/vaults/ingest (`space`). The header gate does not
// see a body, and the route needs no change: it has always refused a space with no tenants row ("Unknown space"), for
// every caller. Pinned here so that check stays: a caller who is not an admin, no header, an unknown space in the body.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });

test('POST /api/indexer/vaults/ingest with body.space unknown is refused and creates nothing', async () => {
  const res = await server.ask('POST', '/api/v1/indexer/vaults/ingest', {}, { projects: [], space: 'ghost-co' });
  expect(res.status, res.text).toBe(400);
  expect(res.json.error).toContain('Unknown space: ghost-co');
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});

test('the same from a known space naming an unknown one in the body', async () => {
  server.addSpaceRow('row-co');
  const res = await server.ask('POST', '/api/v1/indexer/vaults/ingest', asSpace('row-co'), { projects: [], space: 'Ghost-Co' });
  expect(res.status, res.text).toBe(400);
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
