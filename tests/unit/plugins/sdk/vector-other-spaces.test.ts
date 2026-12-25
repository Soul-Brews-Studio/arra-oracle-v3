// #3388: "can another space have written a vector here": any table with a tenant_id counts (member tokens, traces), a space
// is remembered by its tenants row, and a read that fails answers yes.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { otherSpacesExist, rememberNamedSpace } from '@/plugins/sdk/vector-other-spaces.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => env.close());
const digest = () => 'd'.repeat(64); // the shape of a stored hash, not a credential

test('a fresh single-user server has no other space', () => {
  expect(otherSpacesExist({})).toBe(false);
});

test('a member token of a space with no tenants row and no document is enough', () => {
  const { sqlite } = env.dbMod;
  sqlite.prepare('INSERT INTO member_tokens (id, token_hash, login, display_name, tenant_id, scope, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run('mt-1', digest(), 'guest', 'guest', 'Birch', 'write', 1, 'test');
  expect(sqlite.prepare("SELECT 1 FROM tenants WHERE lower(id) = 'birch'").get()).toBeNull();
  expect(otherSpacesExist({})).toBe(true);
  sqlite.prepare("DELETE FROM member_tokens WHERE id = 'mt-1'").run();
  expect(otherSpacesExist({})).toBe(false);
});

test('a remembered space stays: its tenants row is written once, and never for default or `*`', () => {
  const { sqlite } = env.dbMod;
  rememberNamedSpace('default'); rememberNamedSpace('*');
  expect(otherSpacesExist({})).toBe(false);
  rememberNamedSpace(' Cedar '); rememberNamedSpace('cedar');
  expect(sqlite.prepare("SELECT id, status FROM tenants WHERE id <> 'default'").all()).toEqual([{ id: 'cedar', status: 'active' }]);
  expect(otherSpacesExist({})).toBe(true);
  sqlite.prepare("DELETE FROM tenants WHERE id = 'cedar'").run();
});

test('a database that cannot be read answers yes', () => {
  const broken = { prepare: () => { throw new Error('disk I/O error'); } };
  expect(otherSpacesExist({}, broken as never)).toBe(true);
  const { sqlite } = env.dbMod;
  const tenantsOnly = { prepare: (sql: string) => { if (/FROM tenants/.test(sql)) throw new Error('database is locked'); return sqlite.prepare(sql); } };
  expect(otherSpacesExist({}, tenantsOnly as never)).toBe(true);
});
