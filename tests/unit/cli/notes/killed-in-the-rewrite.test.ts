// The move ends with a rewrite of vectors.db. A kill in the middle of it leaves a journal beside the file, which only an open for writing plays back, so
// the dry run and the same command have to get past it themselves. The kill comes from outside, while SQLite writes: one before or after the statement leaves nothing.
import { Database } from 'bun:sqlite';
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { fullBackup } from '@tests/_support/full-backup-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';

const CLI = path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), NOTE = 'learning_2026-12-03_mossgate', COPY = `${NOTE}_0`, text = longText('mossgate');
const box = tempDir('arra-killed-rewrite-'), whole = path.join(box, 'whole'), server = path.join(box, 'server'), full = path.join(box, 'full'), store = path.join(server, 'vectors.db'), journal = `${store}-journal`;
const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: 'test', ORACLE_DATA_DIR: server, ORACLE_REPO_ROOT: server };
delete env.ORACLE_DB_PATH;
const run = (...args: string[]) => {
  const child = Bun.spawnSync([process.execPath, 'run', CLI, ...args], { env });
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
};
const apply = (backup: string) => ['notes', 'move-private-files', '--apply', '--backup', path.join(box, backup), '--full-backup', full];
const size = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
const words = () => fs.readFileSync(store).includes('mossgate');

/** A server whose store has some MB, the way today's adapter makes it: no WAL. */
beforeAll(async () => {
  clear(); oldNote(NOTE, text);
  seed({ id: COPY, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: text });
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(whole, 'ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(path.join(whole, 'oracle.db'));
  const db = new Database(path.join(whole, 'vectors.db'));
  const fill = (table: string, rows: number) => { db.exec(`CREATE TABLE ${table} (data)`); db.query(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?) INSERT INTO ${table} SELECT randomblob(4000) FROM n`).run(rows); };
  fill('first', 500);
  const vectors = new SqliteVecAdapter('notes', path.join(whole, 'vectors.db'), { name: 'fake', dimensions: 4, embed: async (texts: string[]) => texts.map((item, i) => [item.length, i, 1, 0]) } as never);
  await vectors.connect(); await vectors.ensureCollection();
  await vectors.addDocuments([COPY, `${COPY}__chunk_1`].map((id) => ({ id, document: text, metadata: { tenant_id: 'default', type: 'learning' } })) as never);
  await vectors.close();
  fill('other', 8000);
  db.exec('DROP TABLE first'); // the rewrite moves every page to the front
  db.close();
  fullBackup(whole, full);
}, 60_000);

let started = 0;
/** The command, killed when its journal says that a part of the store is written over. On a busy machine it may be through before: once more then. */
async function killed(): Promise<void> {
  for (let tries = 1; tries <= 8; tries += 1) {
    started += 1;
    if (fs.existsSync(server)) fs.renameSync(server, path.join(box, `before-${started}`));
    fs.cpSync(whole, server, { recursive: true });
    const child = Bun.spawn([process.execPath, 'run', CLI, ...apply(`backup-${started}`)], { env, stdout: 'ignore', stderr: 'ignore' });
    while (child.exitCode === null && size(journal) < 6e6) await new Promise((next) => setImmediate(next));
    child.kill('SIGKILL');
    await child.exited;
    if (size(journal) > 0) return;
  }
  throw new Error('never hit');
}

test('the dry run counts as before, and writes nothing beside the store', async () => {
  await killed();
  const beside = () => fs.readdirSync(server).sort().map((name) => [name, size(path.join(server, name))]), before = beside();
  const { code, text: says } = run('notes', 'move-private-files');
  expect([code, says]).toEqual([0, expect.stringContaining('Vectors with text of a private note to remove from the vector stores: 0')]);
  expect(beside()).toEqual(before);
  expect(run('vectors', 'purge-private')).toEqual({ code: 0, text: expect.stringContaining('stores on this disk: 0 vector(s)') });
}, 60_000);

test('the same command finishes, with the same full backup: the words are in no byte of the store', async () => {
  await killed();
  const { code, text: says } = run(...apply('again'));
  expect([code, says]).toEqual([0, expect.not.stringContaining('NOT FINISHED')]);
  expect([words(), size(journal)]).toEqual([false, 0]);
  const db = new Database(store, { readonly: true });
  try { expect([db.query('PRAGMA integrity_check').get(), db.query('SELECT count(*) AS n FROM other').get(), db.query('SELECT count(*) AS n FROM notes_meta').get()]).toEqual([{ integrity_check: 'ok' }, { n: 8000 }, { n: 0 }]); } finally { db.close(); }
  expect(run('notes', 'move-private-files').text).toContain('relic: 0 note file(s)');
}, 60_000);

test('so does `vectors purge-private --apply`', async () => {
  await killed();
  expect(run('vectors', 'purge-private', '--apply')).toEqual({ code: 0, text: expect.stringContaining('SQLite files rewritten') });
  expect([words(), size(journal)]).toEqual([false, 0]);
}, 60_000);
