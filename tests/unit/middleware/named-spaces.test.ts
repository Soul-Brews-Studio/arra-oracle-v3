// #3388: how the server tells "no named space here": no per-space token or key, no private space, no tenants row, no document or trace of another space.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { namedSpacesExist } from '@/middleware/named-spaces.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => env.close());
const secret = () => 's'.repeat(24);

test('a fresh single-user server has none; a `*` or default-only token does not make one', () => {
  expect(namedSpacesExist({})).toBe(false);
  expect(namedSpacesExist({ ORACLE_TENANT_TOKENS: `*=${secret()},default=${secret()}` })).toBe(false);
});

test('a per-space token, a per-space API key, a private space, or a config that does not parse: yes', () => {
  expect(namedSpacesExist({ ORACLE_TENANT_TOKENS: `cedar=${secret()}` })).toBe(true);
  expect(namedSpacesExist({ ORACLE_TENANT_API_KEYS: `maple=${secret()}` })).toBe(true);
  expect(namedSpacesExist({ ORACLE_PRIVATE_SPACES: 'relic' })).toBe(true);
  expect(namedSpacesExist({ ORACLE_TENANT_TOKENS: 'cedar=' })).toBe(true);
});

test('a tenants row is enough, and so is a document of a space with no row', () => {
  const { sqlite } = env.dbMod;
  sqlite.prepare("INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES ('maple', 'maple', 'active', 1, 1)").run();
  expect(namedSpacesExist({})).toBe(true);
  sqlite.prepare("DELETE FROM tenants WHERE id = 'maple'").run();
  expect(namedSpacesExist({})).toBe(false);
  sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('n1', 'Cedar', 'learning', 'n1.md', '[]', 1, 1, 1)").run();
  sqlite.exec("PRAGMA foreign_keys = OFF; DELETE FROM tenants WHERE id != 'default';"); // the insert made the row itself; without it the document still counts
  expect(namedSpacesExist({})).toBe(true);
});
