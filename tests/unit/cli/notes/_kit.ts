// A made-up data dir for the `notes` commands (#3456), its backup, and a runner that keeps what the command prints.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { notesCommand } from '@/cli/commands/notes.ts';
import { runExport } from '@/cli/commands/data-export.ts';
import { MANIFEST_FILE, readManifest, sha256File, type Manifest } from '@/cli/data/manifest.ts';
import type { TableCount } from '@/cli/notes/counts.ts';
import { open, seedNote } from '@tests/unit/indexer/remove-documents/_kit.ts';

export { addPointer, pointer, seedNote, seedSideRows, tablesHolding } from '@tests/unit/indexer/remove-documents/_kit.ts';

export type Conn = ReturnType<typeof open>;

export function world(seed: (sqlite: Conn['sqlite']) => void) {
  const root = tempDir('arra-notes-cli-');
  const dir = path.join(root, 'data'), dbPath = path.join(dir, 'oracle.db'), home = path.join(root, 'home'), backup = path.join(root, 'backup');
  fs.mkdirSync(dir); fs.mkdirSync(home);
  const use = <T>(work: (sqlite: Conn['sqlite']) => T): T => {
    const conn = open(dbPath, false);
    try { return work(conn.sqlite); } finally { conn.storage.close(); }
  };
  use(seed);
  const run = async (...args: string[]) => {
    const lines: string[] = [], errors: string[] = [];
    const code = await notesCommand([...args, '--data-dir', dir], { log: (line) => lines.push(line), fail: (line) => errors.push(line), home });
    return { code, out: lines.join('\n'), err: errors.join('\n') };
  };
  const takeBackup = () => { fs.rmSync(backup, { recursive: true, force: true }); runExport({ outDir: backup, from: dir }); };
  /** --apply with a new backup, and the space typed again when the command names one. */
  const apply = async (...args: string[]) => {
    takeBackup();
    const at = args.indexOf('--space');
    return run(...args, '--apply', '--backup', backup, ...(at < 0 ? [] : ['--confirm', args[at + 1]!]));
  };
  const auditPath = path.join(home, 'arra-exports', 'notes-audit.jsonl');
  const audit = () => (fs.existsSync(auditPath) ? fs.readFileSync(auditPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as AuditLine) : []);
  /** Name, size and content hash of every file in the data dir. */
  const files = () => (fs.readdirSync(dir, { recursive: true }) as string[]).sort().filter((name) => fs.statSync(path.join(dir, name)).isFile())
    .map((name) => `${name} ${Bun.hash(fs.readFileSync(path.join(dir, name)))}`);
  /**
   * The database as new files nobody has opened. bun may keep a closed connection, its lock and all, until its statements are
   * collected, and a restore would take this test process for a server. A real `notes restore` is a process of its own.
   */
  const fresh = () => {
    for (const side of ['', '-wal']) {
      if (!fs.existsSync(dbPath + side)) continue;
      fs.copyFileSync(dbPath + side, `${root}/fresh${side}`);
      fs.renameSync(`${root}/fresh${side}`, dbPath + side);
    }
    fs.rmSync(`${dbPath}-shm`, { force: true });
  };
  return { fresh, root, dir, dbPath, home, backup, use, run, apply, takeBackup, files, auditPath, audit };
}
export interface AuditLine { event: string; run: string; at: string; user: string; command: string | null; space: string | null; data_dir: string; backup: string | null; before?: TableCount[]; after?: TableCount[]; result?: string }

/** Change the manifest of an export, or make it describe its database file as that is now. */
export function editManifest(backup: string, change: (manifest: Manifest) => void) {
  const manifest = readManifest(backup);
  change(manifest);
  fs.writeFileSync(path.join(backup, MANIFEST_FILE), JSON.stringify(manifest));
}
export const reseal = (backup: string) => editManifest(backup, (m) => { m.files.find((file) => file.path === 'oracle.db')!.sha256 = sha256File(path.join(backup, 'oracle.db')); });

/** The 3D map body the server keeps for a space. */
export function keepMap(dir: string, space: string, ids: string[]): string {
  const file = path.join(dir, '.cache', `map3d.oracle.db.${space}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ documents: ids.map((id) => ({ id, title: `title of ${id}` })) }));
  return file;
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
