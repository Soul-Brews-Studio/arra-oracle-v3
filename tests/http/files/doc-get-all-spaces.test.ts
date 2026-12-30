// Studio's Everything lists notes of every space, so a card must open: GET /api/doc/<id> is an all-spaces read (#3299).
// With X-Oracle-Tenant: * it finds a note in another tenant and says which tenant; without it, a note of another space
// stays 404 (#3313); a credential pinned to one space is refused all spaces, as on /api/list.
import { afterEach, expect, test } from 'bun:test';
import { askFull, insert } from '@tests/_support/all-spaces-kit.ts';
import { PINNED_REFUSAL } from '@/middleware/all-spaces.ts';

const savedKeys = process.env.ORACLE_TENANT_API_KEYS;
afterEach(() => { if (savedKeys === undefined) delete process.env.ORACLE_TENANT_API_KEYS; else process.env.ORACLE_TENANT_API_KEYS = savedKeys; });
const EVERYTHING = { 'X-Oracle-Tenant': '*' };

test('Everything opens a note of another space and names its tenant; no header still does not reach it', async () => {
  const all = await askFull('/api/v1/doc/cedar-0', EVERYTHING);
  expect(all.status).toBe(200);
  expect(JSON.parse(all.text)).toMatchObject({ id: 'cedar-0', tenant: 'cedar', type: 'learning' });
  expect((await askFull('/api/v1/doc/cedar-0')).status).toBe(404);
  expect((await askFull('/api/v1/doc/nope', EVERYTHING)).status).toBe(404);
});

test('an id with # (a book passage), encoded as the Feed card does, opens under Everything', async () => {
  insert('plugin_library_demo#12', 'library', 'ψ/library/demo.md', Date.UTC(2026, 11, 21), 'book');
  const res = await askFull(`/api/v1/doc/${encodeURIComponent('plugin_library_demo#12')}`, EVERYTHING);
  expect(res.status).toBe(200);
  expect(JSON.parse(res.text)).toMatchObject({ id: 'plugin_library_demo#12', tenant: 'library', type: 'book' });
});

test('a tenant-pinned credential is refused all spaces on a doc read', async () => {
  process.env.ORACLE_TENANT_API_KEYS = 'cedar=cedar-api-key';
  const res = await askFull('/api/v1/doc/blue-0', { ...EVERYTHING, authorization: 'Bearer cedar-api-key' });
  expect(res.status).toBe(403);
  expect(JSON.parse(res.text).error).toBe(PINNED_REFUSAL);
});
