// Who wrote a trace file, when more than one trace names it. The file repeats the question, and anybody can ask the same question: then
// it is not certain, and a private space's trace keeps it. Which of two was first is told by the row, not by a time the caller may set.
import { beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, oldNote, oldTrace, repoRoot, runWithTenant, seed, write } from '@tests/_support/move-notes-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { filesOfOtherSpaces, traceFilesOf } from '@/indexer/other-space-notes.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { moveDocument } from '@/tiers/move.ts';

const { sqlite } = dbMod, FILE = 'ψ/memory/learnings/2026-12-05_trace-lantern.md';
beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; clear(); });
const put = (question: string | null) => write(FILE, `---\ntitle: t\n${question === null ? '' : `trace_query: "${question}"\n`}---\n\nthe lanternword finding\n`);
function traces(...list: Array<[space: string, at: number]>) {
  list.forEach(([space, at], i) => oldTrace(`t${i}`, space, [FILE], { createdAt: at }));
  sqlite.exec("UPDATE trace_log SET query = 'where is the lantern'");
}
const closedFor = (space: string) => filesOfOtherSpaces(sqlite, [{ id: 'x', source_file: FILE }], space, { root: repoRoot }).has(FILE);
const wroteIt = (space: string) => traceFilesOf(sqlite, space, [FILE], (file) => path.join(repoRoot, file)).has(FILE);

test.each([['with the question', 'where is the lantern'], ['without one', null]])('%s in the file: a private trace keeps it, also when the row of the default space came first', async (_what, question) => {
  put(question); traces(['default', 1], ['relic', 2]);
  expect([closedFor('default'), closedFor('cedar'), closedFor('relic')]).toEqual([true, true, false]);
  for (const reader of ['oracle_read by path', 'GET /api/file']) expect([reader, await READERS[reader]!('default', FILE)]).toEqual([reader, expect.not.stringContaining('lanternword')]);
});

test('a private space learned the same words before: the finding of a trace of the default space stays its own', async () => {
  oldNote('learning_2026-12-01_lamp', 'the lanternword finding, which two of them came to in the same words\n');
  write(FILE, '---\ntitle: t\ntrace_query: "where is the lantern"\n---\n\nthe lanternword finding, which two of them came to in the same words\n'); traces(['default', 1]);
  expect(await READERS['oracle_read by path']!('default', FILE)).toContain('lanternword');
  sqlite.exec('DELETE FROM trace_log');
  expect(await READERS['oracle_read by path']!('default', FILE)).not.toContain('lanternword'); // nothing says whose it is then, and the words are hers
});

test('two private spaces: the first row has it, whatever time the second one says', () => {
  put('where is the lantern'); traces(['relic', 500], ['vesper', 1]);
  expect([closedFor('relic'), closedFor('vesper')]).toEqual([false, true]);
});

test('"a trace of mine wrote it" is no proof when a trace of a private space asked the same', () => {
  put('where is the lantern'); traces(['default', 1]);
  expect(wroteIt('default')).toBe(true);
  oldTrace('cedar', 'cedar', [FILE]); sqlite.exec("UPDATE trace_log SET query = 'where is the lantern'");
  expect(wroteIt('default')).toBe(true); // an open space's trace takes nothing
  oldTrace('hers', 'relic', [FILE]); sqlite.exec("UPDATE trace_log SET query = 'where is the lantern'");
  expect([wroteIt('default'), wroteIt('cedar'), wroteIt('relic')]).toEqual([false, false, true]);
});

const move = (space: string, sourceFile = FILE) => runWithTenant(space, () => moveDocument(sqlite, { sourceFile, tier: 'archive' }, defaultTiers(), repoRoot));
test.each(['relic', 'cedar'])('a tier move of the default space does not write into the finding of %s, though an old run left a row there', (space) => {
  put('where is the lantern'); traces([space, 1]);
  seed({ id: 'learning_2026-12-05_trace-lantern_0', sourceFile: FILE, createdBy: 'indexer', content: 'the lanternword finding' });
  expect(move('default')).toMatchObject({ ok: false, status: 404 });
});

test('nor is there a tier for a closed row whose file is gone: a copy of a private note under another name', () => {
  const words = 'the lanternword is lit at nine and nobody but her says who does it', gone = 'ψ/memory/learnings/2026-12-07_gone.md';
  oldNote('learning_2026-12-06_lamp', words); seed({ id: 'learning_2026-12-07_gone', sourceFile: gone, createdBy: 'indexer', content: words });
  expect(move('default', gone)).toMatchObject({ ok: false, status: 404 });
  sqlite.exec("DELETE FROM oracle_documents WHERE tenant_id = 'relic'"); refreshClosed(sqlite, repoRoot); // without the note it is nobody's copy
  expect(move('default', gone)).toMatchObject({ ok: true, wrote: 'override' });
});
