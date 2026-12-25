// A move that is killed, or that meets an edit: every text is still there afterwards, and the next run finishes the rest.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { backup, clear, count, dbMod, dbPath, exists, fileOf, filesWith, longText, move, oldNote, OWN_TIERS, plan, read, readFrom, readIn, repoRoot, seed, SHARED_TIERS, sourceOf, vaultRoot, write } from '@tests/_support/move-notes-kit.ts';
import { map3dDiskPath } from '@/db/map3d-disk.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { signed } from '@/indexer/note-head.ts';
import { resolvedFileOwnedElsewhere } from '@/tools/read-owner.ts';
import type { Step } from '@/cli/notes/move-private.ts';

const A = 'learning_2026-12-01_alder', B = 'learning_2026-12-02_birch';
const TEXT: Record<string, string> = { [A]: `# Alder\n\n${longText('alder')}\n`, [B]: `# Birch\n\n${longText('birch')}\n` };
/** What the copy holds: the words, and in its head whose they are (moved-files-say-their-space.test.ts). */
const moved = (id: string) => signed(TEXT[id]!, 'relic');
const tiersOf = (file: string) => (exists(file) ? JSON.parse(read(file)) as Record<string, string> : {});
const killAt = (at: Step, which = 0) => { let seen = 0; return (step: Step) => { if (step === at && seen++ === which) throw new Error('killed'); }; };

beforeEach(() => { clear(); for (const id of [A, B]) oldNote(id, TEXT[id]); write(SHARED_TIERS, JSON.stringify({ [fileOf(A)]: 'dream', [fileOf(B)]: 'archive', 'ψ/learn/open.md': 'dream' })); });

for (const step of ['copy', 'row', 'override', 'remove'] as const) for (const which of [0, 1]) {
  test(`killed before "${step}" of file ${which + 1}: readable from its file, and the next run leaves nothing`, async () => {
    expect(() => move(killAt(step, which))).toThrow('killed');
    for (const id of [A, B]) {
      const gone = sourceOf(id)!.startsWith('ψ/tenants/');
      expect(await readFrom('relic', id)).toMatchObject({ content: gone ? moved(id) : TEXT[id], source: 'file' });
      if (gone && step === 'remove') expect(Object.keys(tiersOf(SHARED_TIERS))).not.toContain(fileOf(id)); // goes with its file, not at the end of the run
    }
    const again = move();
    expect(again.moved + again.finished).toBe(which === 1 && step !== 'copy' && step !== 'row' ? 1 : 2 - which);
    for (const id of [A, B]) {
      expect(read(sourceOf(id)!)).toBe(moved(id));
      expect(exists(fileOf(id))).toBe(false);
    }
    expect(tiersOf(SHARED_TIERS)).toEqual({ 'ψ/learn/open.md': 'dream' });
    expect(tiersOf(OWN_TIERS)).toEqual({ [sourceOf(A)!]: 'dream', [sourceOf(B)!]: 'archive' });
    expect(count()).toMatchObject({ notes: 0, finish: 0, unsure: 0, overrides: 0 });
    expect(filesWith('lantern lesson').length).toBe(2);
  });
}

test('killed after the copy, then the old file is edited: it waits for a person and is counted, the notes after it move, and with its id in it it goes', () => {
  expect(() => move(killAt('row'))).toThrow('killed');
  const edited = `${TEXT[A]}an edit after the kill\n`;
  write(fileOf(A), edited);
  expect(move().moved).toBe(1);
  expect([read(fileOf(A)), sourceOf(A)]).toEqual([edited, fileOf(A)]);
  expect(count()).toMatchObject({ unsure: 1 });
  write(fileOf(A), `---\narra_id: ${A}\n---\n\n${edited}`);
  expect(move().moved).toBe(1);
  expect(read(sourceOf(A)!)).toContain('an edit after the kill');
  expect(filesWith('alder lantern lesson').length).toBe(1); // the first copy was only an earlier state of the file
});

test('killed before the remove, then the new copy is edited: the old file still goes, the edit stays', () => {
  expect(() => move(killAt('remove'))).toThrow('killed');
  write(sourceOf(A)!, `${TEXT[A]}an edit of the copy\n`);
  expect(count().finish).toBe(1);
  move();
  expect(exists(fileOf(A))).toBe(false);
  expect(read(sourceOf(A)!)).toContain('an edit of the copy');
});

test('killed before the remove, then both are edited: both texts stay, the old one where nobody else reads it, and counted', () => {
  expect(() => move(killAt('remove'))).toThrow('killed');
  write(fileOf(A), `${TEXT[A]}edit of the old\n`);
  write(sourceOf(A)!, `${TEXT[A]}edit of the new\n`);
  expect(move()).toMatchObject({ edited: 0 }); // with other bytes and no id in it nothing says that it is the note
  expect(filesWith('edit of the old')).toEqual([fileOf(A).slice(2)]);
  expect(countPrivateLeft(dbMod.sqlite, repoRoot).unsure).toBe(1);
  expect(resolvedFileOwnedElsewhere(dbMod.sqlite, fileOf(A), path.join(repoRoot, fileOf(A)), [repoRoot], 'default')).toBe(true);
  expect(read(sourceOf(A)!)).toContain('edit of the new');
});

for (const step of ['row', 'remove'] as const) test(`a file edited while it is moved, before "${step}", keeps the edit`, () => {
  let once = false;
  expect(move((at, file) => { if (at === step && file?.from === fileOf(A) && !once) { once = true; write(fileOf(A), `${TEXT[A]}typed just now\n`); } })).toMatchObject({ moved: 2, edited: 0, left: step === 'row' ? 0 : 1 }); // before the rows change the copy is made again
  expect(filesWith('alder lantern lesson').length).toBe(step === 'row' ? 1 : 2);
  expect(read(step === 'row' ? sourceOf(A)! : fileOf(A))).toContain('typed just now');
  expect(exists(fileOf(A))).toBe(step === 'remove');
});

test('a target with other text in it is kept aside, a half-written copy is written again', () => {
  const [first] = plan().files;
  write(first!.to, 'somebody else\'s words');
  write(`${plan().files[1]!.to}.partial`, 'half');
  expect(move().moved).toBe(2);
  expect(filesWith('somebody else\'s words').length).toBe(1);
  for (const id of [A, B]) expect(read(sourceOf(id)!)).toBe(moved(id));
});

test('the backup restores: database and files back in place, nothing is lost, and the move runs again', async () => {
  const dir = backup();
  move(undefined, { backup: dir });
  const rows = new (await import('bun:sqlite')).Database(path.join(dir, 'oracle.db'), { readonly: true });
  for (const { id, source_file } of rows.query('SELECT id, source_file FROM oracle_documents').all() as { id: string; source_file: string }[]) dbMod.sqlite.prepare('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(source_file, id);
  rows.close();
  fs.cpSync(path.join(dir, 'files'), repoRoot, { recursive: true });
  fs.copyFileSync(path.join(dir, 'tier-overrides.json'), path.join(repoRoot, SHARED_TIERS));
  for (const id of [A, B]) expect(await readIn('relic', id)).toBe(TEXT[id]!);
  expect(count()).toMatchObject({ notes: 2, back: 0, finish: 0 });
  expect(move().moved).toBe(2);
  for (const id of [A, B]) { expect(await readIn('relic', id)).toBe(moved(id)); expect(exists(fileOf(id))).toBe(false); }
  expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
});

test('a note in the vault repo is counted as such, and moves from there when the repo is given', async () => {
  clear();
  const from = 'github.com/acme/widgets/ψ/memory/learnings/2026-12-03_cedarwood.md', id = 'learning_2026-12-03_cedarwood', text = `# C\n\n${longText('cedarwood')}\n`;
  seed({ id, sourceFile: from, createdBy: 'oracle_learn', content: text });
  dbMod.sqlite.exec("UPDATE oracle_documents SET tenant_id = 'relic'");
  fs.mkdirSync(path.dirname(path.join(vaultRoot, from)), { recursive: true });
  fs.writeFileSync(path.join(vaultRoot, from), text);
  expect(count()).toMatchObject({ vault: 1, missing: 0, notes: 0 });
  const dir = backup();
  expect(move(undefined, { plan: plan(vaultRoot), backup: dir }).moved).toBe(1);
  expect(fs.existsSync(path.join(vaultRoot, from))).toBe(false);
  expect(fs.readFileSync(path.join(dir, 'vault-files', from), 'utf-8')).toBe(text);
  expect(read(sourceOf(id)!)).toBe(signed(text, 'relic'));
});

test('the kept answers of the map go with the move', () => {
  const cache = path.join(path.dirname(dbPath), '.cache');
  fs.mkdirSync(cache, { recursive: true });
  for (const file of [path.join(cache, 'map3d.oracle.db.default.json'), map3dDiskPath(dbPath, 'default')]) fs.writeFileSync(file, '{}');
  fs.writeFileSync(path.join(cache, 'other.json'), '{}');
  move();
  expect(fs.readdirSync(cache)).toEqual(['other.json']);
});
