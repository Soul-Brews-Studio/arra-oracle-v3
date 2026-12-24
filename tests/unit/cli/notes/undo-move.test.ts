// `notes undo-move`: the whole state from before the move comes back, rows and bytes, also beside a -wal a killed server left,
// and nothing is changed while the backup or the place is not right.
import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, oldTrace, repoRoot, seed, SHARED_TIERS, write } from '@tests/_support/move-notes-kit.ts';
import { undoMove } from '@/cli/notes/undo-move.ts';
import { movePrivateFiles } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';

const A = 'learning_2026-12-01_alder', DIST = 'learning_2026-12-02_dist', TRACE = 'ψ/memory/learnings/2026-12-02_trace-elm.md';
const IN_VAULT = 'github.com/acme/widgets/ψ/memory/learnings/2026-12-03_cedarwood.md';
let box: string, dbPath: string, backup: string;

/** A copy of the made-up box, so that its database file can be replaced. */
beforeEach(() => {
  clear();
  oldNote(A, longText('alder'));
  seed({ id: `${A}_0`, sourceFile: fileOf(A), createdBy: 'indexer', content: 'alder' });
  oldTrace('elm', 'relic', [TRACE], { writes: TRACE });
  seed({ id: DIST, sourceFile: fileOf(DIST), createdBy: 'oracle_learn', content: 'distilled', file: true });
  dbMod.sqlite.query("UPDATE trace_log SET distilled_to_id = ?, distilled_at = NULL").run(DIST);
  seed({ id: 'learning_2026-12-03_cedarwood', sourceFile: IN_VAULT, createdBy: 'oracle_learn', content: 'cedarwood' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'relic' WHERE source_file = ?").run(IN_VAULT);
  write(SHARED_TIERS, JSON.stringify({ [fileOf(A)]: 'dream' }));
  box = tempDir('arra-undo-'); dbPath = path.join(box, 'oracle.db'); backup = path.join(box, 'backup');
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(box, 'ψ'), { recursive: true });
  fs.mkdirSync(path.dirname(path.join(box, 'vault', IN_VAULT)), { recursive: true });
  fs.writeFileSync(path.join(box, 'vault', IN_VAULT), 'cedarwood');
  dbMod.sqlite.query('VACUUM INTO ?').run(dbPath);
});
const TABLES = ['oracle_documents', 'trace_log', 'oracle_fts', 'settings', 'search_log'];
const state = () => {
  const db = new Database(dbPath, { readonly: true });
  const rows = Object.fromEntries(TABLES.map((table) => [table, db.query(`SELECT * FROM ${table} ORDER BY 1`).all()]));
  db.close();
  const files = Object.fromEntries(['ψ/memory', 'vault'].flatMap((dir) => (fs.readdirSync(path.join(box, dir), { recursive: true }) as string[]).map((name) => path.join(dir, name)))
    .filter((name) => fs.statSync(path.join(box, name)).isFile()).sort().map((name) => [name, fs.readFileSync(path.join(box, name), 'utf-8')]));
  return { rows, files };
};
const moveIt = () => {
  const db = new Database(dbPath);
  try {
    const todo = planMove(db, { root: box, vaultRoot: path.join(box, 'vault') });
    return movePrivateFiles({ sqlite: db, dbPath, root: box, plan: todo, backup });
  } finally { db.close(); }
};
const undo = (over = {}) => undoMove({ root: box, dbPath, backup, apply: true, ...over });

test('rows, copies, a trace, a distilled note, a vault file and the tier list are as before', () => {
  const before = state();
  expect(moveIt()).toMatchObject({ moved: 4, given: 1, copies: 1 });
  const after = state();
  expect(after).not.toEqual(before);
  expect(undo({ apply: false })).toEqual({ files: 4, lists: 1 });
  expect(state()).toEqual(after); // without --apply nothing changes
  const { replaced } = undo();
  expect(state()).toEqual(before);
  expect(fs.existsSync(path.join(replaced!, 'oracle.db'))).toBe(true); // what was replaced is kept
  fs.renameSync(backup, `${backup}-1`);
  expect(moveIt()).toMatchObject({ moved: 4, given: 1 }); // and the move runs again
});

test('a server was killed after the move and left a -wal: it is not replayed into the database that is put back', () => {
  moveIt();
  const child = Bun.spawnSync([process.execPath, '-e', `const { Database } = require('bun:sqlite'); const db = new Database(process.argv[1]); db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0');
    for (let i = 0; i < 300; i += 1) db.query("INSERT INTO settings (key, value, updated_at) VALUES (?, 'x', 1)").run('later-' + i); process.kill(process.pid, 'SIGKILL');`, dbPath], { env: { ...process.env } });
  expect([child.signalCode, fs.statSync(`${dbPath}-wal`).size > 0]).toEqual(['SIGKILL', true]);
  const { replaced } = undo();
  const db = new Database(dbPath);
  expect(db.query('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  expect(db.query("SELECT count(*) AS n FROM settings WHERE key LIKE 'later-%'").get()).toEqual({ n: 0 });
  db.close();
  const old = new Database(path.join(replaced!, 'oracle.db'));
  expect(old.query("SELECT count(*) AS n FROM settings WHERE key LIKE 'later-%'").get()).toEqual({ n: 300 }); // nothing of it is lost
  old.close();
});

test.each(['files', 'aside', 'db'] as const)('killed at "%s": run again, it finishes', (at) => {
  const before = state();
  moveIt();
  expect(() => undo({ onStep: (step: string) => { if (step === at) throw new Error('killed'); } })).toThrow('killed');
  undo();
  expect(state()).toEqual(before);
});

test('who may read a file, and its age, come back too: a closed file does not come back open, an old one not young', () => {
  const file = path.join(box, fileOf(A)), old = new Date('2025-03-04T05:06:07Z');
  fs.chmodSync(file, 0o600); fs.utimesSync(file, old, old); fs.chmodSync(dbPath, 0o600);
  moveIt(); undo();
  const { mode, mtimeMs } = fs.statSync(file);
  expect([mode & 0o777, mtimeMs, fs.statSync(dbPath).mode & 0o777]).toEqual([0o600, old.getTime(), 0o600]);
});

test('a database in the backup that is damaged, though it is the very file that was saved: refused', () => {
  moveIt();
  const list = path.join(backup, 'backup.json'), saved = JSON.parse(fs.readFileSync(list, 'utf-8')) as { db: string };
  const db = path.join(backup, 'oracle.db'), bytes = fs.readFileSync(db);
  bytes.fill(7, 4096, Math.min(bytes.length, 200_000));
  fs.writeFileSync(db, bytes);
  fs.writeFileSync(list, JSON.stringify({ ...saved, db: new Bun.CryptoHasher('sha256').update(bytes).digest('hex') }));
  const after = state();
  expect(undo).toThrow(/nothing was changed|malformed|not a database/);
  expect(state()).toEqual(after);
});

test('the list of what is embedded has no line for a removed copy any more, so its vector is made again', () => {
  const lines = () => { const db = new Database(dbPath); try { return db.query('SELECT chunk_id FROM vector_index_manifest ORDER BY 1').all(); } finally { db.close(); } };
  const db = new Database(dbPath);
  for (const id of [`${A}_0`, 'open']) db.query("INSERT INTO vector_index_manifest (id, chunk_id, source_file, model_key, content_hash, updated_at, indexed_at) VALUES (?1, ?1, 'x', 'm', 'h', 1, 1)").run(id);
  db.close();
  moveIt(); undo();
  expect(lines()).toEqual([{ chunk_id: 'open' }]);
});

test('a backup that is not whole, a new file under an old name, a database in use: refused, nothing changes', () => {
  moveIt();
  const after = state();
  const saved = path.join(backup, 'files', fileOf(A)), text = fs.readFileSync(saved, 'utf-8');
  fs.writeFileSync(saved, 'cut');
  expect(undo).toThrow('1 file(s) of the backup');
  fs.writeFileSync(saved, text);
  fs.writeFileSync(path.join(box, fileOf(A)), 'somebody wrote here since');
  expect(undo).toThrow('new file with other words');
  expect(fs.readFileSync(path.join(box, fileOf(A)), 'utf-8')).toBe('somebody wrote here since');
  fs.unlinkSync(path.join(box, fileOf(A)));
  fs.renameSync(path.join(box, 'vault'), path.join(box, 'away'));
  expect(undo).toThrow('--vault-dir');
  fs.renameSync(path.join(box, 'away'), path.join(box, 'vault'));
  fs.renameSync(path.join(backup, 'backup.json'), path.join(backup, 'x'));
  expect(undo).toThrow('No finished backup');
  fs.renameSync(path.join(backup, 'x'), path.join(backup, 'backup.json'));
  const busy = new Database(dbPath); busy.exec('PRAGMA journal_mode = WAL'); busy.query('SELECT count(*) FROM settings').get();
  try { expect(undo).toThrow('Another program has this database open'); } finally { busy.close(); }
  expect(state()).toEqual(after);
});
