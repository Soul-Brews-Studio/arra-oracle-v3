// #3388: reads of an unknown space are as before: GET list and search answer 200 and empty, for a caller who is not an
// admin, and no tenants row appears. The read-side logs that carry a tenant id (search_log, audit_log, document_access)
// still take their rows: logging a read is not a refused write, and none of them creates a space.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
await server.learn(); // one note in the default space, so "empty" below is the space's answer, not an empty server
const logged = (table: string) => (server.dbMod.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE tenant_id = 'ghost-co'`).get() as { n: number }).n;

test('GET /api/list as an unknown space is 200 and empty', async () => {
  const res = await server.ask('GET', '/api/v1/list', asSpace('ghost-co'));
  expect(res.status, res.text).toBe(200);
  expect(res.json.results).toEqual([]);
  expect(res.json.total).toBe(0);
});

test('GET /api/search as an unknown space is 200 and empty, and the search is logged under that id', async () => {
  const res = await server.ask('GET', '/api/v1/search?q=space+create+note', asSpace('ghost-co'));
  expect(res.status, res.text).toBe(200);
  expect(res.json.results).toEqual([]);
  await Bun.sleep(50); // the search log is written after the answer
  expect(logged('search_log')).toBeGreaterThan(0);
});

test('HEAD is a read too', async () => {
  expect((await server.ask('HEAD', '/api/v1/list', asSpace('ghost-co'))).status).not.toBe(403);
});

test('the reads were audited under that id', () => {
  expect(logged('audit_log')).toBeGreaterThan(0);
});

test('no read created the space', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
