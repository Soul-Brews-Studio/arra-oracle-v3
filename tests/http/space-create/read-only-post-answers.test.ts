// #3388: reads of an unknown space stay as before, also when the read is a POST. A tier dry run
// answers 200 for a caller who is not an admin, a verify report for the owner; the same routes with the body that writes are 403. Nothing is stored.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const token = secret('master'), server = await mount({ ORACLE_MCP_HTTP_TOKEN: token });
const ghost = asSpace('ghost-co');
const gate = (res: { status: number; json: any }) => res.status === 403 && String(res.json?.error ?? '').includes('does not exist on this server');

const REPORTS = [{ check: true }, {}, { check: true, type: 'learning' }];
for (const body of REPORTS) {
  test(`POST /api/v1/verify ${JSON.stringify(body)} under an unknown space: the owner's report, for anyone else the owner rule's 401`, async () => {
    const own = await server.ask('POST', '/api/v1/verify', { ...ghost, ...bearer(token) }, body);
    expect(own.status, own.text).toBe(200);
    const other = await server.ask('POST', '/api/v1/verify', ghost, body);
    expect([other.status, gate(other)], other.text).toEqual([401, false]);
  });
}

const READS: Array<[string, unknown]> = [
  ['/api/v1/tiers/resolve', { dry_run: true }], ['/api/v1/tiers/resolve', {}],
];
for (const [path, body] of READS) {
  test(`POST ${path} ${JSON.stringify(body)} under an unknown space answers as a read`, async () => {
    const res = await server.ask('POST', path, ghost, body);
    expect(res.status, res.text).toBe(200);
  });
}

test('POST /api/v1/tiers/resolve with no body is a dry run too', async () => {
  expect((await server.ask('POST', '/api/v1/tiers/resolve', ghost)).status).toBe(200);
});

const WRITES: Array<[string, unknown]> = [
  ['/api/v1/verify', { check: false }], ['/api/v1/tiers/resolve', { dry_run: false }],
  ['/api/v1/verify', { check: 'true' }], ['/api/v1/tiers/resolve', { dry_run: 0 }], ['/api/v1/verify', [{ check: true }]],
  ['/api/v1/verify/', { check: true }], ['/api/v1/tiers/resolve/now', {}],
];
for (const [path, body] of WRITES) {
  test(`POST ${path} ${JSON.stringify(body)} under an unknown space is 403`, async () => {
    expect(gate(await server.ask('POST', path, ghost, body))).toBe(true);
  });
}

test('a body that is not sent as JSON, or is over the cap, is 403', async () => {
  expect(gate(await server.ask('POST', '/api/v1/verify', { ...ghost, 'content-type': 'text/plain' }, { check: true }))).toBe(true);
  expect(gate(await server.ask('POST', '/api/v1/verify', ghost, { check: true, type: 'x'.repeat(70_000) }))).toBe(true);
});

test('a PUT of a read path is 403', async () => {
  expect(gate(await server.ask('PUT', '/api/v1/verify', ghost, { check: true }))).toBe(true);
});

test('nothing was stored and no space was made', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
