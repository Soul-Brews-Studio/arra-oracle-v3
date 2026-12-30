// An index run adds a line of long forms to the text it stores ("Search expansions: …"). Nobody wrote it: two notes that
// share only this line are two notes, and a copy that has it while the note has not is a copy.
import { beforeEach, expect, test } from 'bun:test';
import { clear, dbMod, fileOf, move, oldNote, plan, seed, sourceOf } from '@tests/_support/move-notes-kit.ts';
import { filesOfOtherSpaces } from '@/indexer/other-space-notes.ts';
import { indexableBody } from '@/indexer/frontmatter.ts';
import { textHash } from '@/indexer/note-text.ts';
import { enrichTextWithAcronyms } from '@/search/acronyms.ts';

const ID = 'learning_2026-12-03_mossgate', WORDS = 'the mossgate door has an API and an MCP server behind it';
const stored = enrichTextWithAcronyms(WORDS), added = stored.slice(WORDS.length);
beforeEach(clear);
const has = (id: string) => sourceOf(id) !== undefined;

test('the line is there, and it is long enough to be taken for a passage', () => expect(added.replace(/\s/g, '').length).toBeGreaterThan(60));

test('two notes that share only the added line, default\'s stay as they are; the one under the private note\'s name is closed for its name, not for the line', () => {
  oldNote(ID, stored); // the private note was indexed too, so its row has the line
  const other = enrichTextWithAcronyms('bread needs an API and an MCP oven, says the baker of the old mill');
  expect(other.endsWith(added)).toBe(true);
  seed({ id: 'mine_bread__chunk_0', sourceFile: 'mine/notes/bread.md', createdBy: 'mine', content: other });
  seed({ id: `${ID}_4`, sourceFile: `github.com/other/box/${fileOf(ID)}`, createdBy: 'indexer', content: other });
  seed({ id: 'learning_bread_0', sourceFile: 'ψ/memory/learnings/bread.md', createdBy: 'indexer', content: added.trim(), file: true }); // nothing but the line
  const before = dbMod.sqlite.query("SELECT * FROM oracle_documents WHERE tenant_id = 'default' ORDER BY id").all();
  expect(before).toHaveLength(3);
  expect(plan()).toMatchObject({ alike: [`${ID}_4`], quotes: [], rowsOnly: [] });
  expect(plan().counts[0]).toMatchObject({ copies: 0 });
  move();
  expect(dbMod.sqlite.query("SELECT * FROM oracle_documents WHERE tenant_id = 'default' ORDER BY id").all()).toEqual(before);
});

test.each([['the copy has it', WORDS, stored], ['the note has it', stored, WORDS]])('%s: found by its name and by its text alone', (_name, note, copy) => {
  oldNote(ID, note);
  seed({ id: `${ID}_0`, sourceFile: `github.com/acme/app/${fileOf(ID)}`, createdBy: 'indexer', content: copy });
  seed({ id: 'mine_renamed__chunk_0', sourceFile: 'mine/notes/renamed.md', createdBy: 'mine', content: copy });
  expect(plan().counts[0]).toMatchObject({ copies: 2 });
  move();
  expect([has(`${ID}_0`), has('mine_renamed__chunk_0'), has(ID)]).toEqual([false, false, true]);
});

test('a file with exactly the note\'s words is the note\'s, also when its row has the line', () => {
  oldNote(ID, stored);
  dbMod.sqlite.query('UPDATE oracle_documents SET created_at = ?').run(Date.now());
  const file = 'ψ/memory/learnings/again.md';
  expect(filesOfOtherSpaces(dbMod.sqlite, [{ id: file, source_file: file, note_hash: textHash(indexableBody(WORDS)) }], 'default').size).toBe(1);
});
