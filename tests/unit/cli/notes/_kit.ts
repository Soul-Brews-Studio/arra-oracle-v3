// A made-up data dir for the `notes` commands (#3456), its backup, and a runner that keeps what the command prints.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { notesCommand } from '@/cli/commands/notes.ts';
import { vacuumInto } from '@/cli/data/copy-db.ts';
import { open, seedNote } from '@tests/unit/indexer/remove-documents/_kit.ts';

export { addPointer, pointer, seedNote, seedSideRows, tablesHolding } from '@tests/unit/indexer/remove-documents/_kit.ts';

export type Conn = ReturnType<typeof open>;

export function world(seed: (sqlite: Conn['sqlite']) => void) {
  const root = tempDir('arra-notes-cli-');
  const dir = path.join(root, 'data'), dbPath = path.join(dir, 'oracle.db'), backup = path.join(root, 'backup.db');
  fs.mkdirSync(dir);
  const use = <T>(work: (sqlite: Conn['sqlite']) => T): T => {
    const conn = open(dbPath, false);
    try { return work(conn.sqlite); } finally { conn.storage.close(); }
  };
  use(seed);
  const run = async (...args: string[]) => {
    const lines: string[] = [], errors: string[] = [];
    const code = await notesCommand([...args, '--data-dir', dir], (line) => lines.push(line), (line) => errors.push(line));
    return { code, out: lines.join('\n'), err: errors.join('\n') };
  };
  const takeBackup = () => { fs.rmSync(backup, { force: true }); vacuumInto(dbPath, backup); };
  const apply = async (...args: string[]) => { takeBackup(); return run(...args, '--apply', '--backup', backup); };
  /** Name, size and content hash of every file in the data dir. */
  const files = () => fs.readdirSync(dir).sort().map((name) => `${name} ${Bun.hash(fs.readFileSync(path.join(dir, name)))}`);
  return { root, dir, dbPath, backup, use, run, apply, takeBackup, files };
}

/** The cleanup that left rows behind: raw SQL on a connection with foreign_keys off. */
export function rawDelete(sqlite: Database, ...ids: string[]) {
  sqlite.run('PRAGMA foreign_keys = OFF');
  for (const id of ids) sqlite.query('DELETE FROM oracle_documents WHERE id = ?').run(id);
}

export const learned = (sqlite: Database, id: string, tenant = 'default') =>
  sqlite.query("INSERT INTO learn_log (document_id, tenant_id, pattern_preview, created_at) VALUES (?, ?, 'secret words', 1)").run(id, tenant);
export const previews = (sqlite: Database) =>
  (sqlite.query('SELECT document_id AS id, pattern_preview AS p FROM learn_log ORDER BY id').all() as Array<{ id: string; p: string | null }>).map((row) => `${row.id}:${row.p !== null}`);
export const notes = (sqlite: Database) => (sqlite.query('SELECT id FROM oracle_documents ORDER BY id').all() as Array<{ id: string }>).map((row) => row.id);
export const seedMany = (sqlite: Database, prefix: string, n: number, tenant = 'default') =>
  sqlite.transaction(() => { for (let i = 0; i < n; i++) seedNote(sqlite, `${prefix}${i}`, tenant); })();
