// `notes undo-move` puts the whole database aside with everything stored since the move. The dry run says that first, in numbers and with the time
// of the backup: a person decides on it.
import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, longText, oldNote, repoRoot } from '@tests/_support/move-notes-kit.ts';
import { movePrivateFiles } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';

const CLI = path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), T = 1_790_000_000_000;
let box: string, dbPath: string, backup: string, from: string;
const undo = (...args: string[]) => { const child = Bun.spawnSync([process.execPath, 'run', CLI, 'notes', 'undo-move', '--data-dir', box, '--backup', backup, ...args], { env: { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: dbPath } }); return { code: child.exitCode, lines: (child.stdout.toString() + child.stderr.toString()).trim().split('\n') }; };
const files = () => (fs.readdirSync(box, { recursive: true }) as string[]).sort();
const withDb = <T>(use: (db: Database) => T): T => { const db = new Database(dbPath); try { return use(db); } finally { db.close(); } };

beforeEach(() => {
  clear(); oldNote('learning_2026-12-01_alder', longText('alder')); oldNote('learning_2026-12-02_birch', longText('birch'), 'default');
  box = tempDir('arra-undo-says-'); dbPath = path.join(box, 'oracle.db'); backup = path.join(box, 'backup');
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(box, 'ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(dbPath);
  from = new Date().toISOString();
  withDb((db) => movePrivateFiles({ sqlite: db, dbPath, root: box, plan: planMove(db, { root: box }), backup }));
});

test('the first line has the time of the backup and what was stored since: notes, threads, messages, traces, marks; and nothing is written', () => {
  const at = JSON.parse(fs.readFileSync(path.join(backup, 'backup.json'), 'utf-8')).at as string;
  expect([at >= from, at <= new Date().toISOString()]).toEqual([true, true]);
  expect(undo().lines[0]).toContain(`since the backup of ${at}: 0 note row(s), 0 thread(s), 0 message(s), 0 trace(s), 0 mark(s) as replaced. An index run of this build brings back what has a file; the rest is only in the database that was put aside.`);
  expect(undo().lines[0]).not.toContain('An older build'); // what the move itself took into the private folder was there before
  withDb((db) => {
    for (const id of ['new-1', 'new-2', 'new-3']) db.query("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES (?1, 'learning', 'x/' || ?1, '[]', ?2, ?2, ?2, 'default')").run(id, T);
    for (const id of ['own-1', 'own-2']) db.query("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES (?1, 'learning', 'ψ/tenants/relic/memory/learnings/' || ?1 || '.md', '[]', ?2, ?2, ?2, 'relic')").run(id, T);
    db.query("UPDATE oracle_documents SET superseded_by = 'new-1', superseded_at = ? WHERE id = 'learning_2026-12-02_birch'").run(T);
    db.query("INSERT INTO trace_log (trace_id, query, created_at, updated_at) VALUES ('t-1', 'q', ?1, ?1)").run(T);
    const thread = db.query("INSERT INTO forum_threads (title, status, created_at, updated_at) VALUES ('t', 'active', ?1, ?1) RETURNING id").get(T) as { id: number };
    for (const n of [1, 2]) db.query("INSERT INTO forum_messages (thread_id, role, content, created_at) VALUES (?, 'human', ?, ?)").run(thread.id, `m${n}`, T);
  });
  const before = files(), { code, lines } = undo();
  expect(code).toBe(0);
  expect(lines[0]).toContain(': 5 note row(s), 1 thread(s), 2 message(s), 1 trace(s), 1 mark(s) as replaced. An index run of this build brings back what has a file');
  expect(lines[0]).toEndWith('An older build does not read ψ/tenants/: 2 of these notes (private spaces) are found again only when this build is back and runs the index for their space.');
  expect(lines.at(-1)).toContain('--apply would put back the database');
  expect(files()).toEqual(before);
});

test('a backup of the build before has no time in it: the time of its list counts. A present database that cannot be read is said, not hidden', () => {
  const list = path.join(backup, 'backup.json'), { at: _, ...rest } = JSON.parse(fs.readFileSync(list, 'utf-8')) as Record<string, unknown>;
  fs.writeFileSync(list, JSON.stringify(rest)); fs.utimesSync(list, T / 1000, T / 1000);
  expect(undo().lines[0]).toContain(`since the backup of ${new Date(T).toISOString()}: 0 note row(s)`);
  fs.writeFileSync(dbPath, 'not a database at all, only some words that somebody wrote there');
  expect(undo().lines[0]).toMatch(/^The present database cannot be read \(.+\): nobody can say what was stored in it/);
});
