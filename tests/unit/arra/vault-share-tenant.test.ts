// oracle_vault share by id (#3316): the note must be in the caller's own tenant. No tenant = the default tenant, so a
// request with no header cannot share another tenant's note by guessing its id.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { noteFrom } from '@/arra/vault.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

const sqlite = new Database(':memory:');
sqlite.exec(`CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, concepts TEXT, origin TEXT, tenant_id TEXT NOT NULL DEFAULT 'default');
  CREATE TABLE oracle_fts_content (c0 TEXT, c1 TEXT, c2 TEXT);
  CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY, content TEXT)`);
for (const [id, tenant] of [['own-note', 'default'], ['acme-note', 'acme']]) {
  sqlite.prepare('INSERT INTO oracle_documents (id, concepts, origin, tenant_id) VALUES (?, ?, NULL, ?)').run(id, '[]', tenant);
  sqlite.prepare('INSERT INTO oracle_fts_content (c0, c1, c2) VALUES (?, ?, ?)').run(id, `Body of ${id}`, '');
}

test('no tenant: the default tenant\'s note is shared, another tenant\'s is "no document"', () => {
  expect(noteFrom(sqlite, { id: 'own-note' }).originId).toBe('own-note');
  expect(() => noteFrom(sqlite, { id: 'acme-note' })).toThrow('no document with id acme-note');
});

test('inside tenant acme: only acme\'s note', () => {
  expect(runWithTenant('acme', () => noteFrom(sqlite, { id: 'acme-note' }).originId)).toBe('acme-note');
  expect(() => runWithTenant('acme', () => noteFrom(sqlite, { id: 'own-note' }))).toThrow('no document');
});
