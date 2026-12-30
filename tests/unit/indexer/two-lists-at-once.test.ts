// The list of closed notes is made by whoever writes copies and by the first reader that finds none: several processes, and a search takes a while. What a run closes while somebody else
// searches is on neither his list nor in what he has read: it stays closed all the same. So is what a joined hub sends, from the moment it is stored.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { clear, dbMod, dbPath, read, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { indexVaultFiles } from '@/arra/vault-index.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { learnBefore } from '@tests/_support/space-notes-kit.ts';

const { sqlite } = dbMod, other = new Database(dbPath), DIR = 'ψ/memory/learnings', KEY = 'private_closed_notes';
const lines = (what: string) => Array.from({ length: 6 }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`).join('\n');
/** A row a run made of a file with the words of the note, after the note was there. */
const copyOf = (word: string, name: string) => {
  seed({ id: `learning_${name}_0`, sourceFile: `${DIR}/${name}.md`, createdBy: 'indexer', content: lines(word), file: true });
  sqlite.query('UPDATE oracle_documents SET created_at = ?1, updated_at = ?1, indexed_at = ?1 WHERE id = ?2').run(Date.now(), `learning_${name}_0`);
};
const EARLY = '2026-12-02_early', LATE = '2026-12-03_late', PAGE = '2026-12-04_page', nobodyReads = async (name: string, word: string) => {
  for (const who of [undefined, 'default', '*', 'cedar']) expect([name, who, await shownTo(who, `${DIR}/${name}.md`, [`learning_${name}_0`], word)]).toEqual([name, who, []]);
};

/** `act` as it is when `meanwhile` happens after the search for what is closed, and before its answer is written down: that is one transaction, which looks for a newer list first. */
function whileSearching(act: () => void, meanwhile: () => void): void {
  const own = sqlite.transaction, back = () => { sqlite.transaction = own; };
  let done = false;
  sqlite.transaction = ((work: () => void) => { back(); done = true; meanwhile(); return own.call(sqlite, work); }) as never;
  try { act(); } finally { back(); }
  expect(done).toBe(true);
}

let garden = '';
beforeEach(async () => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; await learnBefore('relic', lines('harbour')); garden = await learnBefore('relic', lines('garden')); write(`${DIR}/${PAGE}.md`, 'an open page about bread\n'); });
afterAll(() => other.close());

const run = () => { copyOf('garden', LATE); refreshClosed(other, repoRoot); expect([closedAmong(other, [`learning_${LATE}_0`]).size, closedFiles(other, [`${DIR}/${LATE}.md`], 'default').size]).toEqual([1, 1]); };
const SEARCHES: Record<string, () => void> = {
  'a run or a count makes it anew': () => refreshClosed(sqlite, repoRoot),
  'a reader finds none and makes the first': () => { sqlite.query('DELETE FROM settings WHERE key = ?').run(KEY); closedAmong(sqlite, ['x']); },
};
for (const [who, search] of Object.entries(SEARCHES)) test(`${who}, and a run of another process stores a copy and its list meanwhile: both copies are closed, on both handles`, async () => {
  copyOf('harbour', EARLY); refreshClosed(sqlite, repoRoot);
  whileSearching(search, run);
  for (const db of [sqlite, other]) expect([closedAmong(db, [`learning_${EARLY}_0`, `learning_${LATE}_0`]).size, closedFiles(db, [`${DIR}/${EARLY}.md`, `${DIR}/${LATE}.md`, `${DIR}/${PAGE}.md`], 'default').size]).toEqual([2, 2]);
  await nobodyReads(EARLY, 'harbour'); await nobodyReads(LATE, 'garden');
});

test('what the other list closes and the notes do not say any more is open again after the next search', () => {
  copyOf('harbour', EARLY); refreshClosed(sqlite, repoRoot);
  whileSearching(() => refreshClosed(sqlite, repoRoot), run);
  const closed = () => { refreshClosed(sqlite, repoRoot); return [[...closedAmong(sqlite, [`learning_${EARLY}_0`, `learning_${LATE}_0`])].sort(), closedFiles(sqlite, [`${DIR}/${LATE}.md`], 'default').size]; };
  sqlite.query('DELETE FROM oracle_documents WHERE id = ?').run(`learning_${LATE}_0`); sqlite.query('DELETE FROM oracle_fts WHERE id = ?').run(`learning_${LATE}_0`); write(`${DIR}/${LATE}.md`, 'an open page about rye\n');
  expect(closed()).toEqual([[`learning_${EARLY}_0`, `learning_${LATE}_0`], 0]); // no note has the id: only an old vector can be under it
  seed({ id: `learning_${LATE}_0`, sourceFile: `${DIR}/${LATE}.md`, createdBy: 'indexer', content: 'an open page about rye' });
  expect(closed()).toEqual([[`learning_${EARLY}_0`], 0]);
});

test('the other run could not make its list and took the old one away: the search that was under way is not written down, the next reader makes one of its own', async () => {
  copyOf('harbour', EARLY); refreshClosed(sqlite, repoRoot);
  whileSearching(() => refreshClosed(sqlite, repoRoot), () => { copyOf('garden', LATE); other.query('DELETE FROM settings WHERE key = ?').run(KEY); });
  expect(sqlite.query('SELECT 1 FROM settings WHERE key = ?').get(KEY)).toBeNull();
  await nobodyReads(LATE, 'garden'); await nobodyReads(EARLY, 'harbour');
});

test("a hub's page with a private note in it is closed when its row is stored, not when the sync is over; the file of the note itself is not stored", () => {
  refreshClosed(sqlite, repoRoot);
  const seen: unknown[] = [], own = sqlite.transaction, ids = ['hub:org:wiki/tides.md', 'hub:org:wiki/note.md', 'hub:org:wiki/open.md'];
  const stored = () => (other.query("SELECT id FROM oracle_documents WHERE origin = 'hub:org' ORDER BY id").all() as Array<{ id: string }>).map(({ id }) => id);
  sqlite.transaction = ((work: () => void) => { const all = own.call(sqlite, work), look = () => { if (stored().length) seen.push([stored(), [...closedAmong(other, ids)]]); }; return Object.assign(() => { all(); look(); }, { immediate: () => { all.immediate(); look(); } }); }) as never;
  const files = [{ rel: 'wiki/tides.md', content: `# My tides\n\n${lines('harbour')}\n\n${lines('orchard')}\n` }, { rel: 'wiki/note.md', content: read(sourceOf(garden)!) }, { rel: 'wiki/open.md', content: `# Trees\n\n${lines('orchard')}\n` }];
  try { expect(indexVaultFiles(sqlite, 'org', files)).toMatchObject({ added: 2, leftOut: 1 }); } finally { sqlite.transaction = own; }
  expect(seen[0]).toEqual([['hub:org:wiki/open.md', 'hub:org:wiki/tides.md'], ['hub:org:wiki/tides.md']]);
  expect(indexVaultFiles(sqlite, 'org', files)).toMatchObject({ added: 0, updated: 0, unchanged: 2, leftOut: 1 });
  expect([...closedAmong(sqlite, ids)]).toEqual(['hub:org:wiki/tides.md']);
});
