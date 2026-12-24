// `notes undo-move` as a person starts it, when the first try was killed, or the database is gone or damaged: it is the way back from anything.
// And a program that starts while it runs learns nothing into the database that is put aside.
import { Database } from 'bun:sqlite';
import { beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { sums } from '@tests/_support/full-backup-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { letGo, openAlone } from '@/cli/notes/hold-db.ts';
import { undoMove } from '@/cli/notes/undo-move.ts';
import { movePrivateFiles } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';

const SRC = path.resolve(import.meta.dir, '../../../../src'), A = 'learning_2026-12-01_alder';
let box: string, dbPath: string, backup: string, full: string, before: unknown;

const withDb = <T>(file: string, look: (db: Database) => T): T => { const db = new Database(file); try { return look(db); } finally { db.close(); } };
const count = (file: string, key: string) => withDb(file, (db) => (db.query('SELECT count(*) AS n FROM settings WHERE key LIKE ?').get(key) as { n: number }).n);
const state = () => {
  const rows = withDb(dbPath, (db) => ['oracle_documents', 'oracle_fts', 'settings'].map((table) => db.query(`SELECT * FROM ${table} ORDER BY 1`).all()));
  const memory = path.join(box, 'ψ/memory'), names = (fs.readdirSync(memory, { recursive: true }) as string[]).filter((name) => fs.statSync(path.join(memory, name)).isFile()).sort();
  return { rows, files: names.map((name) => [name, fs.readFileSync(path.join(memory, name), 'utf-8')]) };
};
/** A made-up server after its move, with the backup of the whole server from before. */
beforeEach(async () => {
  clear();
  oldNote(A, longText('alder'));
  seed({ id: `${A}_0`, sourceFile: fileOf(A), createdBy: 'indexer', content: 'alder' });
  box = tempDir('arra-back-'); dbPath = path.join(box, 'oracle.db'); backup = path.join(box, 'backup'); full = path.join(box, 'full');
  for (const dir of [box, full]) { fs.cpSync(path.join(repoRoot, 'ψ'), path.join(dir, 'ψ'), { recursive: true }); dbMod.sqlite.query('VACUUM INTO ?').run(path.join(dir, 'oracle.db')); }
  fs.writeFileSync(path.join(full, 'README.md'), 'made up'); sums(full);
  before = state();
  const db = new Database(dbPath); db.exec('PRAGMA journal_mode = WAL');
  expect(movePrivateFiles({ sqlite: db, dbPath, root: box, plan: planMove(db, { root: box }), backup }).moved).toBe(1);
  letGo(db);
  for (let i = 0, free = false; !free; i += 1) try { openAlone(dbPath).close(); free = true; } catch (error) { if (i > 50) throw error; Bun.gc(true); await Bun.sleep(20); } // this process moved it: a statement of its own may live a moment longer
});
const env = { ...process.env, NODE_ENV: 'test' };
function command(...args: string[]) {
  const child = Bun.spawnSync([process.execPath, 'run', path.join(SRC, 'cli/index.ts'), 'notes', 'undo-move', '--data-dir', box, '--backup', backup, ...args], { env });
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
}
const apply = () => command('--apply', '--full-backup', full);
const replaced = () => fs.readdirSync(backup).filter((name) => name.startsWith('replaced-')).sort().map((name) => path.join(backup, name, 'oracle.db'));

test.each(['files', 'aside', 'db', 'placed'])('killed at "%s": there is a database at that moment too, and the same command finishes', (step) => {
  const child = Bun.spawnSync([process.execPath, '-e', `const { undoMove } = await import(${JSON.stringify(path.join(SRC, 'cli/notes/undo-move.ts'))});
    undoMove({ ...JSON.parse(process.argv[1]), apply: true, onStep: (at) => { if (at === '${step}') process.kill(process.pid, 'SIGKILL'); } });`, JSON.stringify({ root: box, dbPath, backup })], { env });
  expect([child.signalCode, fs.existsSync(dbPath)]).toEqual(['SIGKILL', true]);
  expect(withDb(dbPath, (db) => db.query('PRAGMA integrity_check').get())).toEqual({ integrity_check: 'ok' });
  expect(apply()).toEqual({ code: 0, text: expect.stringContaining('Put back: the database') });
  expect(state()).toEqual(before);
});

test('no database there, and its -wal is: the dry run says it, and --apply puts one there that nobody else may read, and into which nothing old is played', () => {
  const db = new Database(dbPath), wal = `${dbPath}-wal`;
  db.exec("INSERT INTO settings (key, value, updated_at) VALUES ('learned last', 'x', 1)");
  const words = fs.readFileSync(wal); // a server that was killed leaves it so
  letGo(db);
  fs.renameSync(dbPath, path.join(box, 'taken-away.db')); fs.writeFileSync(wal, words);
  expect(command()).toEqual({ code: 0, text: expect.stringContaining(`There is no database at ${dbPath} now`) });
  expect(fs.existsSync(dbPath)).toBe(false);
  expect(apply()).toEqual({ code: 0, text: expect.stringContaining('Put back: the database') });
  expect([state(), fs.statSync(dbPath).mode & 0o777]).toEqual([before, 0o600]);
  expect(fs.readFileSync(`${replaced()[0]!}-wal`).equals(words)).toBe(true);
});

test.each<[string, (bytes: Buffer) => Buffer]>([
  ['its header is zeroed', (bytes) => bytes.fill(0, 0, 100)], ['it is no SQLite file', () => Buffer.from('only words, no database. '.repeat(400))], ['it is cut to half', (bytes) => bytes.subarray(0, bytes.length / 2)],
])('a database nobody can open, %s: put aside as it is, and the command says that nobody could be asked who has it open', (_, spoil) => {
  const bytes = Buffer.from(spoil(fs.readFileSync(dbPath)));
  fs.writeFileSync(dbPath, bytes);
  expect(command()).toEqual({ code: 0, text: expect.stringContaining('The backup is complete') });
  expect(apply()).toEqual({ code: 0, text: expect.stringMatching(/nobody could be asked whether something has it open: stop the server first[\s\S]*Put back: the database/) });
  expect(state()).toEqual(before);
  expect(fs.readFileSync(replaced()[0]!).equals(bytes)).toBe(true);
});

/** Opens the database as the server and every MCP process do, and learns something. */
const PROGRAM = `const { createDatabase } = await import(process.argv[1]); require('node:fs').writeFileSync(process.argv[3], 'starts');
try { createDatabase(process.argv[2]).sqlite.exec("INSERT INTO settings (key, value, updated_at) VALUES ('learned meanwhile', 'x', 1)"); console.log('wrote'); } catch (error) { console.log('refused', String(error)); }`;
test.each(['files', 'db'] as const)('a program that starts at "%s": what it learns is in the database in place, or it gets an error', async (step) => {
  const sign = path.join(box, 'started');
  let program: ReturnType<typeof Bun.spawn> | undefined;
  undoMove({ root: box, dbPath, backup, apply: true, onStep: (at) => {
    if (at !== step) return;
    program = Bun.spawn([process.execPath, '-e', PROGRAM, path.join(SRC, 'db/create.ts'), dbPath, sign], { env, stdout: 'pipe' });
    while (!fs.existsSync(sign)) Bun.sleepSync(20);
    Bun.sleepSync(400); // it has the old file open by now, and waits
  } });
  const says = await new Response(program!.stdout as ReadableStream).text();
  expect([says.startsWith('wrote'), count(replaced()[0]!, 'learned meanwhile')]).toEqual([count(dbPath, 'learned meanwhile') === 1, 0]);
  expect(says).toContain('refused');
}, 20_000);

/** The same, but it learns forty things one by one, says how many were stored, and keeps the database open for a while. */
const MANY = `const { createDatabase } = await import(process.argv[1]); require('node:fs').writeFileSync(process.argv[3], 'starts'); let stored = 0;
try { const { sqlite } = createDatabase(process.argv[2]); for (; stored < 40; stored += 1) sqlite.query("INSERT INTO settings (key, value, updated_at) VALUES (?, 'x', 1)").run('many ' + stored); }
catch (error) { console.log(String(error)); } console.log('stored ' + stored); Bun.sleepSync(1500);`;
test('two programs meanwhile, one waits with the old database open, one opens the new one the moment it is there: what each was told is true, and both databases are whole', async () => {
  const said: Array<Promise<string>> = [];
  const start = (name: string, code: string) => {
    const sign = path.join(box, name), program = Bun.spawn([process.execPath, '-e', code, path.join(SRC, 'db/create.ts'), dbPath, sign], { env, stdout: 'pipe' });
    said.push(new Response(program.stdout).text());
    while (!fs.existsSync(sign)) Bun.sleepSync(20);
    Bun.sleepSync(400);
  };
  let tried = '';
  undoMove({ root: box, dbPath, backup, apply: true, onStep: (at) => {
    if (at === 'db') start('one', PROGRAM);
    if (at !== 'placed') return;
    tried = Bun.spawnSync([process.execPath, '-e', `const { Database } = require('bun:sqlite'); try { console.log(new Database(process.argv[1]).query('SELECT count(*) AS n FROM settings').get()); } catch (error) { console.log(String(error)); }`, dbPath], { env }).stdout.toString();
    start('two', MANY);
  } });
  const [one, two] = await Promise.all(said);
  expect(tried).toContain('locked'); // nobody works on the new one before everybody who waited for the old one had his answer
  expect([one!.includes('refused'), two!.trim(), count(dbPath, 'many %')]).toEqual([true, 'stored 40', 40]);
  expect([dbPath, replaced()[0]!].map((file) => withDb(file, (db) => db.query('PRAGMA integrity_check').get()))).toEqual([{ integrity_check: 'ok' }, { integrity_check: 'ok' }]);
  expect([count(replaced()[0]!, 'learned meanwhile'), count(replaced()[0]!, 'many %')]).toEqual([0, 0]);
}, 30_000);

test('a step fails before the new database is in its place: the old one is there and free again, and the same command finishes', () => {
  expect(() => undoMove({ root: box, dbPath, backup, apply: true, onStep: (at) => { if (at === 'db') throw new Error('the disk is full'); } })).toThrow('the disk is full');
  expect(withDb(dbPath, (db) => { db.exec("INSERT INTO settings (key, value, updated_at) VALUES ('still at work', 'x', 1)"); return db.query('PRAGMA integrity_check').get(); })).toEqual({ integrity_check: 'ok' });
  expect(apply()).toEqual({ code: 0, text: expect.stringContaining('Put back: the database') });
  expect(state()).toEqual(before);
});

test('the backup lies on another disk: the old database goes there whole, also the rows of its -wal, and nobody can open it meanwhile', () => {
  const left = Bun.spawnSync([process.execPath, '-e', `const { Database } = require('bun:sqlite'); const db = new Database(process.argv[1]); db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0');
    for (let i = 0; i < 300; i += 1) db.query("INSERT INTO settings (key, value, updated_at) VALUES (?, 'x', 1)").run('later-' + i); process.kill(process.pid, 'SIGKILL');`, dbPath], { env });
  expect([left.signalCode, fs.statSync(`${dbPath}-wal`).size > 0]).toEqual(['SIGKILL', true]);
  const link = spyOn(fs, 'linkSync').mockImplementation(() => { throw Object.assign(new Error('another disk'), { code: 'EXDEV' }); });
  let tried = '';
  try {
    undoMove({ root: box, dbPath, backup, apply: true, onStep: (at) => {
      if (at === 'db') tried = Bun.spawnSync([process.execPath, '-e', `const { Database } = require('bun:sqlite'); try { console.log(new Database(process.argv[1]).query('SELECT count(*) AS n FROM settings').get()); } catch (error) { console.log(String(error)); }`, dbPath], { env }).stdout.toString();
    } });
    expect(link).toHaveBeenCalledTimes(1);
  } finally { link.mockRestore(); }
  expect(tried).toContain('locked');
  expect(fs.existsSync(`${replaced()[0]}-wal`)).toBe(false); // its rows are in the file itself
  expect([count(replaced()[0]!, 'later-%'), withDb(replaced()[0]!, (db) => db.query('PRAGMA integrity_check').get())]).toEqual([300, { integrity_check: 'ok' }]);
  expect(state()).toEqual(before);
});
