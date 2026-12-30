// #3388: the gate is one fetch layer, so it holds on every route that writes under the X-Oracle-Tenant space, not only
// POST /api/learn. Each route below, as a caller who is not an admin under an unknown space: 403 with the same message,
// whatever the body, and nothing stored. The same request as the default space is not answered by the gate.
// Not here: POST /mcp (its bearer check answers 401 first) and the POSTs that only read (read-only-post-answers.test.ts).
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });

const WRITES: Array<[string, string]> = [
  ['POST', '/api/v1/learn'], ['PUT', '/api/v1/learn/some-id'], ['DELETE', '/api/v1/learn/some-id'],
  ['POST', '/api/v1/doc'], ['PATCH', '/api/v1/doc/some-id'],
  ['POST', '/api/v1/supersede'], ['POST', '/api/v1/supersede/document'],
  ['POST', '/api/v1/traces'], ['POST', '/api/v1/traces/from-search'], ['POST', '/api/v1/traces/some-id/link'], ['DELETE', '/api/v1/traces/some-id/link'],
  ['POST', '/api/v1/traces/some-id/distill'],
  ['PUT', '/api/v1/tiers'], ['PATCH', '/api/v1/tiers/some-key'], ['POST', '/api/v1/tiers/move'], ['POST', '/api/v1/tiers/tool/remember'],
  ['POST', '/api/v1/vault/sync'], ['POST', '/api/v1/arra/vault'],
  ['POST', '/api/v1/indexer/start'], ['POST', '/api/v1/indexer/reindex'], ['POST', '/api/v1/indexer/scan'], ['POST', '/api/v1/indexer/vaults/ingest'],
  ['POST', '/api/v1/handoff'], ['POST', '/api/v1/research/note'],
  ['POST', '/api/v1/menu/items'], ['POST', '/api/v1/settings/'],
  ['POST', '/api/v1/connect/token'], ['POST', '/api/v1/connect/invites'],
  ['POST', '/api/v1/tenants'],
  ['POST', '/a-plugin-route/outside-api'],
];

for (const [method, path] of WRITES) {
  test(`${method} ${path} as an unknown space is 403`, async () => {
    const res = await server.ask(method, path, asSpace('ghost-co'), {});
    expect(res.status, res.text).toBe(403);
    expect(res.json.error).toContain('space "ghost-co" does not exist on this server');
  });
}

test('none of them stored anything under that id', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
  expect((server.dbMod.sqlite.prepare("SELECT COUNT(*) AS n FROM trace_log WHERE tenant_id = 'ghost-co'").get() as { n: number }).n).toBe(0);
});

test('the same routes as the default space are not answered by the gate', async () => {
  for (const [method, path] of WRITES.filter(([, path]) => path !== '/api/v1/vault/sync' && !path.includes('indexer'))) {
    const res = await server.ask(method, path, {}, {});
    expect([method, path, (res.json?.error ?? '').includes?.('does not exist on this server')]).toEqual([method, path, false]);
  }
});
