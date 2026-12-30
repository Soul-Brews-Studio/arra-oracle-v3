// The steps lead to a second move: a file that was left goes home after somebody typed its lines, or an older build ran in between. Each move has a backup of
// its own, and they are undone one by one, the newest first. Another order leaves notes without a file: it is refused before anything is changed.
import { Database } from 'bun:sqlite';
import { beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot } from '@tests/_support/move-notes-kit.ts';
import { letGo, openToReplace } from '@/cli/notes/hold-db.ts';
import { movePrivateFiles, type Step } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';
import { undoMove } from '@/cli/notes/undo-move.ts';

const NOTE = (name: string) => `learning_2026-12-01_${name}`, [ALDER, BIRCH, LATER] = [NOTE('alder'), NOTE('birch'), NOTE('later')];
let box: string, dbPath: string;
const at = (file: string) => path.join(box, file), first = () => at('b1'), second = () => at('b2');
const withDb = <T>(look: (db: Database) => T): T => { const db = new Database(dbPath); try { return look(db); } finally { letGo(db); } };
/** Every row and every file outside the private folders. */
const state = () => {
  const names = (fs.readdirSync(at('ψ/memory'), { recursive: true }) as string[]).filter((name) => name.endsWith('.md')).sort();
  return { rows: withDb((db) => ['oracle_documents', 'oracle_fts', 'settings'].map((table) => db.query(`SELECT * FROM ${table} ORDER BY 1`).all())), files: names.map((name) => [name, fs.readFileSync(at(`ψ/memory/${name}`), 'utf-8')]) };
};
const move = (backup: string, onStep?: (step: Step) => void) => withDb((db) => movePrivateFiles({ sqlite: db, dbPath, root: box, plan: planMove(db, { root: box }), backup, onStep }));
const undo = (backup: string, apply = true) => undoMove({ root: box, dbPath, backup, apply });
/** What an older build stores for the space meanwhile: a row, and its file in the shared folder. */
const store = (id: string) => withDb((db) => {
  db.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES (?1, 'relic', 'learning', ?2, '[]', ?3, ?3, ?3, 'oracle_learn')").run(id, fileOf(id), Date.now());
  db.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(id, longText(id));
  fs.writeFileSync(at(fileOf(id)), longText(id));
});
const goHome = (id: string) => { const file = at(fileOf(id)); fs.writeFileSync(file, `---\narra_space: relic\narra_private: true\n---\n\n${fs.readFileSync(file, 'utf-8')}`); };
const refused = (backup: string, why: RegExp) => { const now = state(); for (const apply of [false, true]) expect(() => undo(backup, apply)).toThrow(why); expect(state()).toEqual(now); expect(fs.readdirSync(backup).filter((name) => name.startsWith('replaced-'))).toEqual([]); };

/** A made-up server with a note the move takes, and one it leaves: somebody edited its file. */
beforeEach(() => {
  clear();
  for (const id of [ALDER, BIRCH]) oldNote(id, longText(id));
  fs.appendFileSync(path.join(repoRoot, fileOf(BIRCH)), '\nand a line somebody typed by hand\n');
  box = tempDir('arra-order-'); dbPath = at('oracle.db');
  fs.cpSync(path.join(repoRoot, 'ψ'), at('ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(dbPath);
});

test('two moves: the first backup is refused while the second move is in place; the newest first, and each state comes back row by row', () => {
  const start = state();
  expect(move(first()).moved).toBe(1);
  goHome(BIRCH); store(LATER);
  const between = state();
  expect(move(second()).moved).toBe(2);
  refused(first(), /A later move is still in place: it took 2 file\(s\)[\s\S]*nothing was changed\. Several moves are undone one by one, the newest first/);
  expect(undo(second()).files).toBe(2);
  expect(state()).toEqual(between);
  const birch = at(fileOf(BIRCH));
  fs.renameSync(birch, at('birch')); // by hand
  refused(first(), /If that move is undone, and you took them away yourself since, put them back first:\n.*2026-12-01_birch\.md$/);
  fs.renameSync(at('birch'), birch);
  expect(undo(first()).files).toBe(1);
  expect(state()).toEqual({ rows: start.rows, files: [start.files[0]!, ...between.files] }); // what was typed, and the file stored since, stay
});

test('the second move took only what was stored after the first backup, which knows nothing of it: the first is refused all the same, or that note would have a file and no row', () => {
  move(first()); store(LATER);
  const between = state();
  expect(move(second()).moved).toBe(1);
  refused(first(), /A later move is still in place: it took 1 file\(s\)[\s\S]*the newest first/);
  const now = fs.readFileSync(dbPath);
  fs.writeFileSync(dbPath, 'no database, only some words that somebody wrote there. '.repeat(100)); // and when nobody can ask the present one: the second backup has that note
  for (const apply of [false, true]) expect(() => undo(first(), apply)).toThrow(/A later move is still in place: it took 1 file\(s\)/);
  fs.writeFileSync(dbPath, now);
  undo(second());
  expect(state()).toEqual(between);
  expect(undo(first()).files).toBe(1);
});

test('the note the second move took is gone since: the first can be undone. The second after it is refused', () => {
  move(first()); store(LATER); move(second());
  withDb((db) => db.query('DELETE FROM oracle_documents WHERE id = ?').run(LATER));
  expect(undo(first()).files).toBe(1);
  refused(second(), /1 file\(s\) an earlier move took away lie in the shared folder again[\s\S]*the newest first[\s\S]*2026-12-01_alder\.md/);
});

test.each(['taken away', 'renamed'])('a move was undone, an older build ran on, and a file it had put back is %s by hand: the next move can be undone, a backup without the length of the journal cannot tell', (how) => {
  goHome(BIRCH); move(first()); undo(first()); store(LATER);
  const gone = how === 'renamed' ? ALDER : BIRCH; // the first one that move took, and the last
  if (how === 'renamed') fs.renameSync(at(fileOf(gone)), at(fileOf(NOTE('alder-2')))); else fs.unlinkSync(at(fileOf(gone)));
  const between = state(), list = path.join(second(), 'backup.json');
  expect(move(second()).moved).toBe(how === 'renamed' ? 3 : 2);
  const { journal, ...older } = JSON.parse(fs.readFileSync(list, 'utf-8'));
  expect(journal).toEqual({ relic: 4 }); // each file of the first move, and that it was done
  fs.writeFileSync(list, JSON.stringify(older));
  refused(second(), new RegExp(`A later move is still in place: it took 1 file\\(s\\)[\\s\\S]*put them back first:\\n.*${path.basename(fileOf(gone))}$`));
  fs.writeFileSync(list, JSON.stringify({ ...older, journal }));
  undo(second());
  expect(state()).toEqual(between);
});

test('a move that was killed and run again has two backups, and the first one has everything: it alone is the way back', () => {
  goHome(BIRCH);
  const start = state();
  let copies = 0;
  expect(() => move(first(), (step) => { if (step === 'copy' && (copies += 1) === 2) throw new Error('killed'); })).toThrow('killed');
  expect(move(second()).moved).toBe(1);
  expect(undo(first(), false).files).toBe(2);
  undo(first());
  expect(state()).toEqual(start);
});

test('a note that went home and was deleted since, and one stored under a name that is free again: no later move', () => {
  goHome(BIRCH); move(first());
  withDb((db) => db.query('DELETE FROM oracle_documents WHERE id = ?').run(ALDER));
  store(NOTE('birch-2'));
  withDb((db) => db.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(fileOf(BIRCH), NOTE('birch-2')));
  fs.unlinkSync(at(fileOf(NOTE('birch-2')))); // its file is gone, only the row names it
  store(LATER);
  const between = state();
  expect(move(second()).moved).toBe(1);
  undo(second());
  expect(state()).toEqual(between);
});

test('a program takes the new database the moment it is let go: the undo has checked it before, and says that it is done. Until then every program that waits for the old one had its turn', () => {
  move(first());
  let program: Database | null = null, placed = false;
  const freed: number[] = [], gc = Bun.gc, spy = spyOn(Bun, 'gc').mockImplementation(((force: boolean) => {
    const done = gc(force);
    if (placed) freed.push(performance.now()); // first the old one, last the new one
    if (placed && !program) try { program = new Database(dbPath); program.exec('BEGIN EXCLUSIVE'); } catch { program?.close(); program = null; } // held by the undo still
    return done;
  }) as never);
  try {
    expect(undoMove({ root: box, dbPath, backup: first(), apply: true, onStep: (step) => { if (step === 'placed') placed = true; } }).files).toBe(1);
    expect(program).not.toBeNull();
    expect(freed.at(-1)! - freed[0]!).toBeGreaterThan(200); // a program that waits for a lock asks again after 100 ms at most
  } finally { spy.mockRestore(); (program as Database | null)?.close(); }
});

test('the copy of the backup\'s database is damaged on its way: the database in place is not replaced', () => {
  move(first());
  const now = state(), put = fs.renameSync, spy = spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    put(from, to);
    if (String(to).endsWith('.from-backup')) { const bytes = fs.readFileSync(to as string); bytes.fill(7, 4096, 60_000); fs.writeFileSync(to as string, bytes); }
  });
  try { expect(() => undo(first())).toThrow(); } finally { spy.mockRestore(); }
  expect(state().rows).toEqual(now.rows);
});

test('the database that gives its place away is held, and when it is let go it takes no file away that the new one has beside it by then', () => {
  const ends = ['-wal', '-shm', '-journal'], beside = () => ends.map((end) => fs.existsSync(dbPath + end));
  withDb((db) => { db.exec('PRAGMA journal_mode = WAL'); db.exec("INSERT INTO settings (key, value, updated_at) VALUES ('last word', 'x', 1)"); });
  const held = openToReplace(dbPath);
  for (const end of ends) if (fs.existsSync(dbPath + end)) fs.renameSync(dbPath + end, `${at('aside')}${end}`); // as the undo does
  expect(fs.existsSync(`${at('aside')}-wal`)).toBe(false); // what was in it is in the database now
  for (const end of ends) fs.writeFileSync(dbPath + end, 'of the new one');
  letGo(held);
  expect(beside()).toEqual([true, true, true]);
});
