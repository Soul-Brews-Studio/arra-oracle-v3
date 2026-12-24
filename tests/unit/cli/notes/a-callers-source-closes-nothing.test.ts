// `source` is a word any caller may write. An older build stored what it distilled from a private trace in the default space, and its log line, `Trace awakening <trace>`, is the only thing
// that says so when the trace is gone: such a note is closed until a person has looked. Since the private spaces have folders of their own a distill stores in the space of its trace,
// so the same words on a later note are only words: they close neither that note nor the file it names.
import { beforeEach, expect, test } from 'bun:test';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, plan, repoRoot, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';

const { sqlite } = dbMod, PAGE = 'ψ/memory/learnings/2026-12-03_hill.md', OPEN = expect.arrayContaining(['read by id', 'search', 'list']);
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; write(PAGE, '# The hill\n\nthe hillmark stands above the harbour, and the path goes round it twice\n'); });

test('a later note that says it was distilled, and then names a file of the owner: everything of his stays open', async () => {
  const his = String((await call('POST', '/api/learn', { pattern: 'the toolmark of the owner\n\nhe wrote it with his own tool on a quiet evening' })).body.id);
  await reindex(); refreshClosed(sqlite, repoRoot);
  const ids = (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').all(PAGE) as Array<{ id: string }>).map(({ id }) => id), file = sourceOf(his)!;
  const open = async () => [closedAmong(sqlite, [his, ...ids]).size, plan().left, await shownTo(undefined, PAGE, ids, 'hillmark'), await shownTo(undefined, file, [his], 'toolmark')];
  expect(ids.length).toBeGreaterThan(0);
  expect(await open()).toEqual([0, [], OPEN, OPEN]);
  for (const [n, name] of [PAGE, file].entries()) {
    const made = await call('POST', '/api/learn', { pattern: `sparrow walks ${n}`, source: 'Trace awakening zzz' });
    expect([made.status, (await call('PUT', `/api/learn/${encodeURIComponent(String(made.body.id))}`, { sourceFile: name })).status]).toEqual([200, 200]);
  }
  for (const when of ['at the next count', 'after an index run']) {
    refreshClosed(sqlite, repoRoot);
    expect([when, ...await open()]).toEqual([when, 0, [], OPEN, OPEN]);
    await reindex();
  }
});

test('a note from before with that line, whose trace is gone, is closed', async () => {
  refreshClosed(sqlite, repoRoot);
  const id = String((await call('POST', '/api/learn', { pattern: 'the reedmark of a trace\n\nnobody can say whose it was', source: 'Trace awakening gone' })).body.id);
  for (const [table, key] of [['oracle_documents', 'id'], ['learn_log', 'document_id']]) sqlite.query(`UPDATE ${table} SET created_at = created_at - 86400000 WHERE ${key} = ?`).run(id);
  refreshClosed(sqlite, repoRoot);
  expect([[...closedAmong(sqlite, [id])], await shownTo(undefined, sourceOf(id)!, [id], 'reedmark')]).toEqual([[id], []]);
});
