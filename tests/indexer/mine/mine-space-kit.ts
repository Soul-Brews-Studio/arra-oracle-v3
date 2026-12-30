// Shared setup for the mine tenancy tests (#3383): a mined folder plus a row another space left on the same source_file.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDatabase } from '@/db/index.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

export { mineFolder, runWithTenant };
const dirs: string[] = [];
export const cleanup = () => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); };

export function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-mine-space-'));
  dirs.push(root);
  const notes = path.join(root, 'notes');
  fs.mkdirSync(notes);
  fs.writeFileSync(path.join(notes, 'a.md'), '# Alpha\nbody text');
  return { notes, dbPath: path.join(root, 'oracle.db') };
}

/** A row in `tenant` that sits on the same source_file mine writes, under an id mine would not keep. */
export function seedStale(dbPath: string, tenant: string, id: string, sourceFile: string) {
  const { sqlite, storage } = createDatabase(dbPath);
  const now = Date.now();
  sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(tenant, tenant, 'active', now, now);
  sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES (?, ?, 'learning', ?, '[]', ?, ?, ?, 'mine')").run(id, tenant, sourceFile, now, now, now);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, 'cedar private text', '');
  storage.close();
}

export function counts(dbPath: string, id: string) {
  const { sqlite, storage } = createDatabase(dbPath);
  const doc = (sqlite.prepare('SELECT count(*) n FROM oracle_documents WHERE id = ?').get(id) as { n: number }).n;
  const fts = (sqlite.prepare('SELECT count(*) n FROM oracle_fts WHERE id = ?').get(id) as { n: number }).n;
  storage.close();
  return { doc, fts };
}
