// The edges of "whose is this file": default's own text that a private member saved too, a private row whose file was edited, a
// folder below ψ that is mined, and a server without private spaces.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found, longText, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, dbPath, fileOf, oldNote, own, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { filesOfOtherSpaces } from '@/indexer/other-space-notes.ts';
import { textHash } from '@/indexer/note-text.ts';
import { hiddenFiles } from '@/vault/space-files.ts';

beforeEach(clear);
const age = (file: string, ms: number) => fs.utimesSync(path.join(repoRoot, file), new Date(ms), new Date(ms));

test('default\'s guide, saved by a private member too: an edit of its tags and two index runs do not take it from default', async () => {
  const guide = 'ψ/memory/learnings/guide.md', body = longText('harborguide');
  write(guide, `---\ntitle: g\ntags: [a]\n---\n\n${body}\n`);
  await reindex();
  const before = found('harborguide', 'default');
  expect(before.length).toBeGreaterThan(0);
  oldNote('learning_2026-12-09_saved', body); // the very same words
  write(guide, `---\ntitle: g\ntags: [a, b]\n---\n\n${body}\n`);
  age(guide, Date.now() + 3_600_000); // the edit is newer than the private note
  dbMod.sqlite.query("UPDATE oracle_documents SET created_at = created_at - 7200000, indexed_at = indexed_at - 7200000 WHERE tenant_id = 'default'").run();
  await reindex();
  dbMod.sqlite.query("UPDATE oracle_documents SET indexed_at = ? WHERE tenant_id = 'default'").run(Date.now() + 3_600_000); // what a run that wrote them again leaves
  await reindex();
  expect(found('harborguide', 'default')).toEqual(before);
  write('ψ/memory/learnings/guide-again.md', body); // a new file with the words of the note is taken for the note
  expect([...filesOfOtherSpaces(dbMod.sqlite, [{ id: 'x', source_file: 'ψ/memory/learnings/guide-again.md', note_hash: textHash(body) }], 'default')]).toEqual(['ψ/memory/learnings/guide-again.md']);
});

test('a private row with a chosen id whose file was edited: not shown and not indexed, also when the file looks older; a row default gets there later changes nothing', () => {
  const file = 'ψ/memory/learnings/plan.md';
  seed({ id: 'my-plan', sourceFile: file, createdBy: 'oracle_learn', content: 'the mossgate plan', file: true }); own('my-plan');
  write(file, 'words edited by hand since\n');
  expect([...hiddenFiles(dbMod.sqlite, [file], 'default')]).toEqual([file]);
  dbMod.sqlite.query('UPDATE oracle_documents SET created_at = ?').run(Date.now());
  age(file, Date.now() - 86_400_000);
  expect([...hiddenFiles(dbMod.sqlite, [file], 'default')]).toEqual([file]);
  age(file, Date.now());
  seed({ id: 'default-plan', sourceFile: file, createdBy: 'oracle_learn' });
  expect([...hiddenFiles(dbMod.sqlite, [file], 'default')]).toEqual([file]);
});

test('arra mine on a folder below ψ leaves private notes out, and takes out what an earlier one stored', async () => {
  const id = 'learning_2026-12-03_mossgate';
  oldNote(id, longText('mossgate'));
  write('ψ/memory/learnings/open.md', longText('openpier'));
  const mine = () => runWithTenant(undefined, () => mineFolder({ dir: path.join(repoRoot, 'ψ/memory/learnings'), dbPath } as never));
  const { ORACLE_PRIVATE_SPACES: spaces } = process.env;
  process.env.ORACLE_PRIVATE_SPACES = ''; await mine(); process.env.ORACLE_PRIVATE_SPACES = spaces; // an older build
  expect(found('mossgate', 'default').length).toBeGreaterThan(0);
  await mine();
  expect(found('mossgate', 'default')).toEqual([]);
  expect(found('openpier', 'default').length).toBeGreaterThan(0);
  expect(read(fileOf(id))).toContain('mossgate');
});

test('without a private space too, a named space\'s long note is not indexed into default and default does not read its file', async () => {
  const undo = setEnv({ ORACLE_PRIVATE_SPACES: undefined });
  try {
    const file = oldNote('learning_2026-12-03_cedarnote', longText('cedarnote'), 'cedar');
    expect(filesOfOtherSpaces(dbMod.sqlite, [{ id: file, source_file: file }], 'default').size).toBe(1);
    await reindex();
    expect(found('cedarnote', 'default')).toEqual([]);
    expect(found('cedarnote', 'cedar').length).toBeGreaterThan(0);
  } finally { undo(); }
});
