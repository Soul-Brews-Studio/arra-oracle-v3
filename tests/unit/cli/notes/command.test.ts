// The command around the move: counts only, a backup is required, and --data-dir never leaves the folder it is given.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, seed } from '@tests/_support/note-writers-kit.ts';
import { sums } from '@tests/_support/full-backup-kit.ts';
import '@tests/_support/space-notes-kit.ts';
import { readFullBackup } from '@/cli/notes/full-backup.ts';

const ID = 'learning_2026-12-07_fernlock';
const FILE = 'ψ/memory/learnings/2026-12-07_fernlock.md';
seed({ id: ID, sourceFile: FILE, createdBy: 'oracle_learn', content: 'fernlock text', file: true });
dbMod.sqlite.prepare("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = ?").run(ID);
const copy = path.join(root, 'copy');
fs.mkdirSync(copy);
fs.cpSync(path.join(repoRoot, 'ψ'), path.join(copy, 'ψ'), { recursive: true });
dbMod.sqlite.query('VACUUM INTO ?').run(path.join(copy, 'oracle.db'));

const ENV = { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: path.join(root, 'data', 'oracle.db') };
function run(...args: string[]) {
  const child = Bun.spawnSync([process.execPath, 'run', path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), 'notes', 'move-private-files', ...args], { env: ENV });
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
}
/** As step 1 of the docs has it. */
const FULL = path.join(root, 'full');
function fullBackup(dir = FULL) {
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(dir, 'ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(path.join(dir, 'oracle.db'));
  fs.writeFileSync(path.join(dir, 'README.md'), 'made up');
  return sums(dir);
}
fullBackup();
const listing = () => fs.readdirSync(copy, { recursive: true }).map(String).sort();

test('a dry run prints counts, no name or title, and writes nothing', () => {
  const before = listing();
  const { code, text } = run('--data-dir', copy);
  expect(code).toBe(0);
  expect(text).toContain('relic: 1 note file(s)');
  expect(text).not.toContain('fernlock');
  expect(listing()).toEqual(before);
});

test('--apply without a backup is refused', () => {
  expect(run('--data-dir', copy, '--apply').code).toBe(1);
  const given = ['--data-dir', copy, '--apply', '--backup', path.join(root, 'b-none')];
  expect(run(...given).text).toContain('--apply needs --full-backup');
  const part = (name: string, spoil: (dir: string) => void) => { const dir = fullBackup(path.join(root, name)); spoil(dir); return fs.existsSync(path.join(dir, 'SHA256SUMS')) ? sums(dir) : dir; };
  for (const [dir, why] of [
    [path.join(root, 'nowhere'), 'is not there'], [copy, 'the server uses'],
    [part('no-readme', (dir) => fs.unlinkSync(path.join(dir, 'README.md'))), 'has no README.md'], [part('no-sums', (dir) => fs.unlinkSync(path.join(dir, 'SHA256SUMS'))), 'has no SHA256SUMS'],
    [part('no-db', (dir) => fs.unlinkSync(path.join(dir, 'oracle.db'))), 'has no oracle.db'], [part('no-notes', (dir) => fs.renameSync(path.join(dir, 'ψ'), path.join(dir, 'other'))), 'has no folder ψ'],
    [part('empty-notes', (dir) => { fs.renameSync(path.join(dir, 'ψ'), path.join(dir, 'other')); fs.mkdirSync(path.join(dir, 'ψ')); }), 'holds no note file'],
    [part('broken-db', (dir) => fs.writeFileSync(path.join(dir, 'oracle.db'), 'not a database, only some words of a text')), 'does not read back'],
  ] as const) { const { code, text } = run(...given, '--full-backup', dir); expect([why, code, text.includes(why)]).toEqual([why, 1, true]); }
  expect(fs.existsSync(path.join(root, 'b-none'))).toBe(false);
  const damaged = path.join(root, 'damaged.db'); fs.writeFileSync(damaged, 'not a database');
  const [saved, now] = readFullBackup(FULL, { root: copy, dbPath: damaged }); // an undo has to be able to start then
  expect([saved, now]).toEqual([expect.stringContaining('Rows: relic 1. Note files: 1.'), expect.stringContaining('CANNOT BE READ')]);
  expect(fs.existsSync(path.join(copy, FILE))).toBe(true);
});

test('a ψ that is a link out of the data dir is refused', () => {
  const linked = path.join(root, 'linked');
  fs.mkdirSync(linked);
  fs.symlinkSync(path.join(repoRoot, 'ψ'), path.join(linked, 'ψ'));
  expect(run('--data-dir', linked, '--apply', '--backup', path.join(root, 'b0'), '--full-backup', FULL).text).toContain('link out of it');
});

test('--apply moves the files of the copy only', () => {
  const { code, text } = run('--data-dir', copy, '--apply', '--backup', path.join(root, 'b1'), '--full-backup', FULL);
  expect(text).toContain('Full backup read back');
  expect(text).toContain('Moved 1 file(s), 1 row(s) updated');
  expect([code, text]).toEqual([0, expect.any(String)]);
  expect(fs.existsSync(path.join(copy, FILE))).toBe(false);
  expect(fs.existsSync(path.join(repoRoot, FILE))).toBe(true);
  expect(run('--data-dir', copy).text).toContain('relic: 0 note file(s)');
});

const HOLD = `const { Database } = require('bun:sqlite'); const db = new Database(process.argv[1]); db.query('SELECT count(*) FROM oracle_documents').get();
console.log('open'); await Bun.sleep(60000); db.query('SELECT 1').get();`;
test('--apply is refused while another program has the database open, and changes nothing', async () => {
  const busy = path.join(root, 'busy');
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(busy, 'ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(path.join(busy, 'oracle.db'));
  const wal = new (await import('bun:sqlite')).Database(path.join(busy, 'oracle.db')); wal.exec('PRAGMA journal_mode = WAL'); wal.close();
  const server = Bun.spawn([process.execPath, '-e', HOLD, path.join(busy, 'oracle.db')], { env: ENV, stdout: 'pipe' });
  try {
    await server.stdout.getReader().read();
    const { code, text } = run('--data-dir', busy, '--apply', '--backup', path.join(root, 'b2'), '--full-backup', FULL);
    expect(text).toContain('Another program has this database open');
    expect(code).toBe(1);
    expect(fs.existsSync(path.join(busy, FILE)) && !fs.existsSync(path.join(root, 'b2'))).toBe(true);
  } finally { server.kill(); await server.exited; }
  const cli = path.resolve(import.meta.dir, '../../../../src/cli/index.ts');
  const both = [1, 2].map((n) => Bun.spawn([process.execPath, 'run', cli, 'notes', 'move-private-files', '--data-dir', busy, '--apply', '--backup', path.join(root, `two-${n}`), '--full-backup', FULL], { env: ENV, stdout: 'pipe', stderr: 'pipe' }));
  // two movers at once: one is refused or comes after the other, or each finds the other there and both are refused; never do two move
  const said = await Promise.all(both.map(async (child) => (await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])).join('\n')));
  const moved = said.filter((text) => text.includes('Moved 1 file')).length;
  const others = said.filter((text) => text.includes('Another program') || text.includes('Moved 0 file')).length;
  expect({ moved, others, said: moved + others === 2 ? '' : said }).toEqual({ moved: moved && 1, others: moved ? 1 : 2, said: '' });
  expect(fs.existsSync(path.join(busy, FILE))).toBe(moved === 0);
  const at = path.join(busy, 'ψ/tenants/relic/memory/learnings');
  expect(fs.existsSync(at) ? fs.readdirSync(at).length : 0).toBe(moved);
}, 30_000);

test('a database that is a link out of the data dir is refused', () => {
  const dir = path.join(root, 'dblink');
  fs.mkdirSync(path.join(dir, 'ψ'), { recursive: true });
  fs.symlinkSync(path.join(copy, 'oracle.db'), path.join(dir, 'oracle.db'));
  expect(run('--data-dir', dir).text).toContain('is a link');
});
