// What the move leaves, and what it says about it: somebody's new file under an old name, a file behind a link, an old handoff.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, count, dbMod, dbPath, exists, fileOf, filesWith, move, oldNote, plan, read, repoRoot, root, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { heldPath } from '@/cli/notes/journal.ts';

const ID = 'learning_2026-12-03_guide';
beforeEach(() => { clear(); oldNote(ID, 'the mossgate guide has these words\n'); });

test('the note\'s file was removed and somebody wrote another one of that name: left, with its index row', () => {
  write(fileOf(ID), '# Bread\n\nflour, water and salt, nothing else\n');
  seed({ id: `${ID}_0`, sourceFile: fileOf(ID), createdBy: 'indexer', content: 'flour, water and salt, nothing else' });
  expect(count()).toMatchObject({ notes: 0, unsure: 1, copies: 0 });
  expect(plan().left).toEqual([fileOf(ID)]);
  move();
  expect(read(fileOf(ID))).toContain('flour');
  expect(sourceOf(`${ID}_0`)).toBe(fileOf(ID));
});

test('an edited note: its name alone is not enough, the note\'s id in the file is', () => {
  write(fileOf(ID), 'the mossgate guide has these words\nand a new line\n');
  expect(count()).toMatchObject({ notes: 0, unsure: 1 });
  write(fileOf(ID), `---\narra_id: ${ID}\n---\n\nthe mossgate guide has these words\nand a new line\n`);
  expect(count()).toMatchObject({ notes: 1, unsure: 0 });
});

test('the folder is a link out of the notes root: the file is there, so it is counted and named, not called missing', () => {
  const away = path.join(root, 'away');
  fs.rmSync(away, { recursive: true, force: true });
  fs.renameSync(path.join(repoRoot, 'ψ/memory/learnings'), away);
  fs.symlinkSync(away, path.join(repoRoot, 'ψ/memory/learnings'));
  expect(count()).toMatchObject({ notes: 0, missing: 0, outside: 1 });
  expect(plan().left).toEqual([fileOf(ID)]);
  expect(countPrivateLeft(dbMod.sqlite, repoRoot).files).toBe(1);
});

test('an edit waits in the private folder and somebody has a new file under the old name: the edit lies beside the note, the file stays', () => {
  expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
  const to = sourceOf(ID)!, held = heldPath(repoRoot, to);
  fs.renameSync(path.join(repoRoot, fileOf(ID)), held);
  fs.appendFileSync(held, 'an edit just before the kill\n');
  seed({ id: 'open-guide', sourceFile: fileOf(ID), createdBy: 'oracle_learn', content: 'an open guide', file: true });
  expect(count().finish).toBe(1);
  move();
  expect(read(to)).not.toContain('an edit just before the kill'); // the copy is never written over
  const kept = filesWith('an edit just before the kill');
  expect([kept.length, kept.every((file) => file.startsWith('tenants/relic/'))]).toEqual([1, true]);
  expect([read(fileOf(ID)), fs.existsSync(held), count().finish]).toEqual(['an open guide', false, 0]);
});

test('killed after the old file was taken out, then somebody writes a file of that name by hand: theirs is not removed', () => {
  expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
  const held = heldPath(repoRoot, sourceOf(ID)!);
  fs.renameSync(path.join(repoRoot, fileOf(ID)), held);
  write(fileOf(ID), 'their own words, no row names it yet\n');
  move();
  expect([read(fileOf(ID)), fs.existsSync(held)]).toEqual(['their own words, no row names it yet\n', false]);
});

test('the same, and a tool of the default space wrote the very same words there: its file stays', () => {
  expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
  const file = fileOf(ID), words = read(file);
  fs.renameSync(path.join(repoRoot, file), heldPath(repoRoot, sourceOf(ID)!));
  seed({ id: 'their-own', sourceFile: file, createdBy: 'plugin:x', content: words, file: true });
  move();
  expect([fs.existsSync(path.join(repoRoot, file)) && read(file), sourceOf('their-own')]).toEqual([words, file]);
});

test('--names lists what moves and the old handoffs with date and size; without it they are a number', () => {
  const file = 'ψ/inbox/handoff/2026-12-01_10-00_tide.md';
  write(file, 'tide\n');
  fs.utimesSync(path.join(repoRoot, file), new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T10:00:00Z'));
  const vault = path.join(root, 'org-vault'), old = 'github.com/acme/app/ψ/inbox/handoff/2026-12-02_old.md';
  fs.mkdirSync(path.dirname(path.join(vault, old)), { recursive: true });
  fs.writeFileSync(path.join(vault, old), 'older words\n');
  const run = (...args: string[]) => {
    const child = Bun.spawnSync([process.execPath, 'run', path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), 'notes', 'move-private-files', '--vault-dir', vault, ...args], { env: { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: dbPath } });
    return child.stdout.toString() + child.stderr.toString();
  };
  const gone = oldNote('learning_2026-12-01_kelp');
  fs.unlinkSync(path.join(repoRoot, gone));
  const plain = run(), named = run('--names');
  expect([plain.includes('1 not on disk'), plain.includes(gone), named.includes(`not on disk: ${gone}`)]).toEqual([true, false, true]);
  expect(plain).toContain('2 old handoff(s) in a shared inbox');
  expect(plain).not.toContain('tide');
  expect(named).toContain('2 old handoff(s) in a shared inbox');
  expect(named).toContain(`handoff: 2026-12-01  5 bytes  ${path.join(repoRoot, file)}`);
  expect(named).toMatch(new RegExp(`handoff: \\d{4}-\\d\\d-\\d\\d  12 bytes  .*${path.basename(old)}`));
  expect(named).toContain(`moves to relic: ${fileOf(ID)}`);
  expect(exists(file)).toBe(true);
});
