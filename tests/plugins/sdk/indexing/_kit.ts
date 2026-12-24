// The SDK test database plus a document of the `acme` tenant, for the #3328 host.indexing no-tenant tests.
import { openSdkTestDb } from '../_db.ts';

export async function openWithAcmeDoc() {
  const env = await openSdkTestDb();
  const now = Date.now();
  env.dbMod.sqlite.prepare('INSERT INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('acme', 'acme', 'active', now, now);
  env.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES ('acme-doc', 'learning', 'ψ/acme.md', '[]', ?, ?, ?, 'acme')").run(now, now, now);
  env.dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('acme-doc', 'acme secret plans', '');
  return env;
}
