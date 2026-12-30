// The list of what is closed belongs to one database and one notes root, and says which. A copied data folder has a list that names the folder it was copied from: the copy is
// judged by its own files, and nobody looks at the ones of the original. A process with another notes root adds to the list of the server, and does not replace it.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { backup, clear, dbMod, oldNote, repoRoot, root, seed, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn, oldRun } from '@tests/_support/space-notes-kit.ts';
import { movePrivateFiles } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';
import { undoMove } from '@/cli/notes/undo-move.ts';
import { closedAmong, closedFiles, closeFirst, keepListForHere, refreshAfterRun, refreshClosed, storeClosed } from '@/indexer/closed-notes.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, REPO = path.resolve(import.meta.dir, '../../..'), DAY = 86_400_000, COPY = path.join(root, 'copy'), VAULT = path.join(process.env.GHQ_ROOT!, 'github.com/acme/vault');
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`).join('\n');
const OLD = 'ψ/memory/learnings/2026-12-20_old-here.md', NEW = 'ψ/memory/learnings/2026-12-20_new-here.md', HANDOFF = 'ψ/inbox/handoff/2026-01-05_10-30_lantern.md', VAULTED = 'github.com/acme/app/ψ/inbox/handoff/2026-01-05_10-30_vaulted.md';
const aged = (file: string, days: number) => { const at = new Date(Date.now() - days * DAY); fs.utimesSync(file, at, at); };
const rowsOf = (db: Database, file: string) => (db.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default'").all(file) as Array<{ id: string }>).map(({ id }) => id);
const list = (db: Database) => JSON.parse((db.query("SELECT value FROM settings WHERE key = 'private_closed_notes'").get() as { value: string }).value) as { rows: string[]; files: Record<string, string>; psi: string };
/** Of both pages: are their rows on the list, all or none? */
const shut = (db: Database) => { const on = new Set(list(db).rows); return [OLD, NEW].map((file) => { const ids = rowsOf(db, file); return ids.length > 0 && (ids.every((id) => on.has(id)) || !ids.some((id) => on.has(id))) ? on.has(ids[0]!) : 'some'; }); };

beforeEach(async () => {
  clear(); for (const dir of [COPY, VAULT]) fs.rmSync(dir, { recursive: true, force: true });
  write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); write(HANDOFF, `# A hand-off\n\n${lines('lantern', 3)}\n`);
});
afterAll(() => { for (const dir of [COPY, VAULT]) fs.rmSync(dir, { recursive: true, force: true }); });

/** Two pages with all the words of a private note: here the one is older than the note and the other newer, in the copy it is the other way round. */
async function copied(): Promise<Database> {
  fs.mkdirSync(path.dirname(path.join(VAULT, VAULTED)), { recursive: true }); fs.writeFileSync(path.join(VAULT, VAULTED), lines('vaulted', 3)); dbMod.setSetting('vault_repo', 'github.com/acme/vault');
  asBefore(await learnIn('relic', lines('harbour', 20)));
  for (const file of [OLD, NEW]) write(file, `${lines('harbour', 20)}\n`); aged(path.join(repoRoot, OLD), 9);
  await oldRun('default'); refreshClosed(sqlite, repoRoot);
  expect([shut(sqlite), Object.keys(list(sqlite).files).includes(VAULTED)]).toEqual([[false, true], true]);
  fs.mkdirSync(COPY); sqlite.exec(`VACUUM INTO '${path.join(COPY, 'oracle.db')}'`); fs.cpSync(path.join(repoRoot, 'ψ'), path.join(COPY, 'ψ'), { recursive: true, preserveTimestamps: true });
  aged(path.join(COPY, OLD), 0); aged(path.join(COPY, NEW), 9);
  return new Database(path.join(COPY, 'oracle.db'));
}
const isOfCopy = (db: Database) => { expect(shut(db)).toEqual([true, false]); expect(fs.realpathSync(list(db).psi)).toBe(fs.realpathSync(path.join(COPY, 'ψ'))); };

test('the move of a copied data folder judges by the files of the copy, and does not look into the vault of the original', async () => {
  const db = await copied(), before = list(sqlite);
  try {
    movePrivateFiles({ sqlite: db, dbPath: path.join(COPY, 'oracle.db'), root: COPY, plan: planMove(db, { root: COPY, vaultRoot: null }), backup: backup() });
    isOfCopy(db); expect(Object.keys(list(db).files)).not.toContain(VAULTED);
  } finally { db.close(); }
  expect(list(sqlite)).toEqual(before);
});

test('an index run on a copied data folder judges by the files of the copy', async () => {
  (await copied()).close();
  const before = list(sqlite), env = { ...process.env, ORACLE_DATA_DIR: COPY, ORACLE_DB_PATH: path.join(COPY, 'oracle.db'), ORACLE_REPO_ROOT: COPY };
  const child = Bun.spawnSync([process.execPath, path.join(REPO, 'src/indexer/cli.ts')], { cwd: REPO, env });
  expect([child.exitCode, child.stdout.toString() + child.stderr.toString()]).toEqual([0, expect.stringContaining('Indexing complete!')]);
  const db = new Database(path.join(COPY, 'oracle.db'));
  try { isOfCopy(db); } finally { db.close(); }
  expect(list(sqlite)).toEqual(before);
}, 30_000);

for (const [whose, itsOwn] of [['these notes: it is good for them', true], ['other notes: the next read makes one', false]] as const) test(`an undo puts the old database back, whose list was made for ${whose}`, () => {
  const other = itsOwn ? COPY : path.join(root, 'other'), dbPath = path.join(COPY, 'oracle.db'), to = backup(); fs.mkdirSync(path.join(other, 'ψ'), { recursive: true });
  oldNote('learning_2026-12-01_moved'); fs.mkdirSync(COPY, { recursive: true }); sqlite.exec(`VACUUM INTO '${dbPath}'`); fs.cpSync(path.join(repoRoot, 'ψ'), path.join(COPY, 'ψ'), { recursive: true, preserveTimestamps: true });
  const db = new Database(dbPath);
  storeClosed(db, { rows: [], files: {} }, undefined, other);
  expect(movePrivateFiles({ sqlite: db, dbPath, root: COPY, plan: planMove(db, { root: COPY }), backup: to }).moved).toBe(1); db.close();
  undoMove({ root: COPY, dbPath, backup: to, apply: true });
  const back = new Database(dbPath, { readonly: true });
  try { expect(back.query("SELECT source_file FROM oracle_documents WHERE id = 'learning_2026-12-01_moved'").get()).toEqual({ source_file: 'ψ/memory/learnings/2026-12-01_moved.md' }); expect(back.query("SELECT key FROM settings WHERE key = 'private_closed_notes'").all().length).toBe(itsOwn ? 1 : 0); } finally { back.close(); }
});

test('what a run closed before it stored it stays closed in every list made meanwhile, until that run is done', async () => {
  refreshClosed(sqlite, repoRoot);
  closeFirst(sqlite, ['page_0', 'page_1']);
  await countPrivateNotes(); // finds nothing of them: the rows are not there yet
  refreshAfterRun(sqlite, ['another-run_0']);
  for (const id of ['page_0', 'page_1']) seed({ id, sourceFile: `github.com/acme/app/ψ/memory/learnings/${id}.md`, createdBy: 'indexer' });
  expect([...closedAmong(sqlite, ['page_0', 'page_1', 'another-run_0'])]).toEqual(['page_0', 'page_1']);
  refreshAfterRun(sqlite, ['page_0']); // from here on its words decide, as for every row
  expect([...closedAmong(sqlite, ['page_0', 'page_1'])]).toEqual(['page_1']);
  await countPrivateNotes(); refreshAfterRun(sqlite, ['another-run_0']);
  expect([...closedAmong(sqlite, ['page_0', 'page_1'])]).toEqual(['page_1']);
});

test('the server makes the list for its own notes root when another process made it for one of its own', () => {
  const other = path.join(root, 'other'); fs.mkdirSync(path.join(other, 'ψ'), { recursive: true });
  storeClosed(sqlite, { rows: [], files: {} }, undefined, other); // no list was there, and the first who needed one was a run with other notes
  expect([...closedFiles(sqlite, [HANDOFF], 'default')]).toEqual([]);
  keepListForHere();
  expect([...closedFiles(sqlite, [HANDOFF], 'default')]).toEqual([HANDOFF]);
  storeClosed(sqlite, { rows: [], files: {} }, undefined, other);
  expect([...closedFiles(sqlite, [HANDOFF], 'default')]).toEqual([HANDOFF]);
});
