// An undo brings the old database and the old files back. What somebody has changed since in a note that was there already goes with the present ones: other
// words, another tier, an edit in a moved file. The dry run and the answer say how many, by space, in numbers. What the move itself changed is no change.
import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { fullBackup } from '@tests/_support/full-backup-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, oldTrace, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { movePrivateFiles } from '@/cli/notes/move-private.ts';
import { planMove } from '@/cli/notes/private-files.ts';

const CLI = path.resolve(import.meta.dir, '../../../../src/cli/index.ts');
const NOTE = (name: string) => `learning_2026-12-01_${name}`, [ALDER, ELM, BIRCH, OAK, GIVEN] = [NOTE('alder'), NOTE('elm'), NOTE('birch'), NOTE('oak'), NOTE('given')];
let box: string, dbPath: string, backup: string;
const withDb = <T>(use: (db: Database) => T): T => { const db = new Database(dbPath); try { return use(db); } finally { db.close(); } };
const undo = (...args: string[]) => {
  const child = Bun.spawnSync([process.execPath, 'run', CLI, 'notes', 'undo-move', '--data-dir', box, '--backup', backup, ...args], { env: { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: dbPath } });
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
};
const moved = (id: string) => path.join(box, withDb((db) => (db.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string }).f));

/** A made-up server after its move: it took two notes, and handed a distilled one of the default space to the trace's space. */
beforeEach(() => {
  clear();
  for (const id of [ALDER, ELM]) oldNote(id, longText(id));
  for (const id of [BIRCH, OAK, GIVEN]) oldNote(id, longText(id), 'default');
  oldTrace('t-given', 'relic', []);
  dbMod.sqlite.prepare("UPDATE trace_log SET distilled_to_id = ? WHERE trace_id = 't-given'").run(GIVEN);
  seed({ id: `${ALDER}_0`, sourceFile: fileOf(ALDER), createdBy: 'indexer', content: longText(ALDER) });
  box = tempDir('arra-undo-changed-'); dbPath = path.join(box, 'oracle.db'); backup = path.join(box, 'backup');
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(box, 'ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(dbPath);
  withDb((db) => movePrivateFiles({ sqlite: db, dbPath, root: box, plan: planMove(db, { root: box }), backup }));
});

test('nothing was changed since: what the move did is not counted', () => {
  expect(withDb((db) => db.query('SELECT tenant_id AS t FROM oracle_documents WHERE id = ?').get(GIVEN))).toEqual({ t: 'relic' });
  expect(undo()).toEqual({ code: 0, text: expect.stringMatching(/words, concepts or type: none; tier: none\.\nMoved files edited since then: none\.\n/) });
});

test('words, concepts, tier and a hand edit, by space: in the dry run, and in the answer of the undo', () => {
  withDb((db) => {
    for (const id of [ALDER, BIRCH]) db.query("UPDATE oracle_fts SET content = content || ' and one more line' WHERE id = ?").run(id);
    db.query(`UPDATE oracle_documents SET concepts = '["other"]', updated_at = updated_at + 1 WHERE id = ?`).run(OAK);
    db.query("UPDATE oracle_documents SET tier = 'core' WHERE id = ?").run(ELM);
    db.query('UPDATE oracle_documents SET indexed_at = indexed_at + 5, updated_at = updated_at + 5 WHERE id = ?').run(GIVEN); // read again, no word changed
  });
  fs.appendFileSync(moved(ELM), '\na line typed by hand\n');
  const says = /words, concepts or type: default 2, relic 1; tier: relic 1\.\nMoved files edited since then: relic 1\. An edited one stays/;
  const { code, text } = undo();
  expect([code, text]).toEqual([0, expect.stringMatching(says)]);
  for (const word of ['alder', 'elm', 'birch', 'oak']) expect(text).not.toContain(word);
  const done = undo('--apply', '--full-backup', fullBackup(box, path.join(tempDir('arra-undo-full-'), 'full')));
  expect(done).toEqual({ code: 0, text: expect.stringMatching(/Put back: the database/) });
  expect(done.text).toMatch(says);
});

test('the present database is damaged: what was edited in the moved files is said all the same', () => {
  fs.appendFileSync(moved(ELM), '\na line typed by hand\n');
  fs.writeFileSync(dbPath, 'not a database at all, only some words that somebody wrote there');
  expect(undo()).toEqual({ code: 0, text: expect.stringMatching(/^The present database cannot be read[^\n]+\nMoved files edited since then: relic 1\./) });
});
