// A note with a mark, a broken list or a record of its own does not stop the move for the notes after it, and a kill leaves no
// trace of a removed copy on record.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, exists, fileOf, move, oldNote, oldTrace, OWN_TIERS, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { MOVE_JOURNAL } from '@/indexer/moved-files.ts';

const { sqlite } = dbMod;
const DIST = 'learning_2026-12-02_dist', NEXT = 'learning_2026-12-09_later';
const mark = (id: string) => sqlite.query('SELECT superseded_by AS by, superseded_reason AS why FROM oracle_documents WHERE id = ?').get(id);
beforeEach(() => {
  clear(); sqlite.exec('DELETE FROM search_log');
  oldTrace('t', 'relic', []);
  seed({ id: DIST, sourceFile: fileOf(DIST), createdBy: 'oracle_learn', content: 'distilled lantern', file: true });
  sqlite.query('UPDATE trace_log SET distilled_to_id = ?').run(DIST);
  oldNote(NEXT);
});

test('a distilled note that another note of default replaced, and one that it replaced: handed over without the marks', () => {
  for (const id of ['newer', 'older']) seed({ id, sourceFile: `ψ/memory/${id}.md`, createdBy: 'oracle_learn' });
  sqlite.query("UPDATE oracle_documents SET superseded_by = 'newer', superseded_at = 1, superseded_reason = 'why' WHERE id = ?").run(DIST);
  sqlite.query("UPDATE oracle_documents SET superseded_by = ?, superseded_reason = 'lantern' WHERE id = 'older'").run(DIST);
  expect(move()).toMatchObject({ moved: 2, given: 1 });
  expect([mark(DIST), mark('older')]).toEqual([{ by: null, why: null }, { by: null, why: null }]);
  expect(found('lantern', 'relic')).toEqual([DIST]);
  expect(exists(fileOf(NEXT))).toBe(false);
});

test('concepts that are not a list do not stop it', () => {
  sqlite.query("UPDATE oracle_documents SET concepts = 'not json' WHERE id = ?").run(DIST);
  expect(move()).toMatchObject({ moved: 2, given: 1 });
});

test('killed after a trace file\'s rows: its copy\'s id is off the records of default already', () => {
  clear(); sqlite.exec('DELETE FROM search_log');
  const file = 'ψ/memory/learnings/2026-12-05_trace-merger.md', copy = 'learning_2026-12-05_trace-merger_0';
  oldTrace('m', 'relic', [file], { writes: file });
  seed({ id: copy, sourceFile: file, createdBy: 'indexer' });
  dbMod.db.insert(dbMod.searchLog).values({ query: 'q', tenantId: 'default', createdAt: 1, resultsCount: 1, results: JSON.stringify([{ id: copy }]) } as never).run();
  expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
  move();
  expect(exists(file)).toBe(false); // the first run had pointed the trace at the copy already
  expect(sqlite.query('SELECT results FROM search_log').all()).toEqual([{ results: null }]);
});

test('two trace files that had one old name, one after the other: both texts stay', () => {
  clear();
  const file = 'ψ/memory/learnings/2026-12-05_trace-merger.md';
  oldTrace('one', 'relic', [file], { writes: file, text: 'the first merger text' });
  move();
  oldTrace('two', 'relic', [file], { writes: file, text: 'the second merger text' });
  move();
  const named = (sqlite.query('SELECT found_learnings AS f FROM trace_log ORDER BY trace_id').all() as { f: string }[]).map(({ f }) => (JSON.parse(f) as string[])[0]!);
  expect(new Set(named).size).toBe(2);
  expect([read(named[0]!), read(named[1]!)].map((text) => /the (first|second) merger/.exec(text)?.[1])).toEqual(['first', 'second']);
});

test('a journal line that was cut in the middle: the next one is on its own line, and the move is finished', () => {
  clear();
  oldNote(NEXT);
  const journal = `ψ/tenants/relic/${MOVE_JOURNAL}`;
  write(journal, '{"from":"ψ/memory/lear');
  expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
  expect(read(journal).split('\n').slice(0, 2)).toEqual(['{"from":"ψ/memory/lear', expect.stringMatching(/^\{"from".*\}$/)]);
  expect(move().finished).toBe(1);
  expect(exists(fileOf(NEXT))).toBe(false);
});

test('a tier override as the first thing a private space writes: the folder is kept out of git', async () => {
  fs.rmSync(path.join(repoRoot, 'ψ/tenants'), { recursive: true, force: true });
  const { writeOverride } = await import('@/tiers/store.ts');
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  runWithTenant('relic', () => writeOverride(repoRoot, 'imported/hushword.md', 'dream'));
  expect([read('ψ/tenants/relic/.gitignore'), exists(OWN_TIERS)]).toEqual(['*\n', true]);
});
