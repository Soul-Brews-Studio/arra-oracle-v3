// A closed row gets no vector job, and an index run writes its rows and makes the jobs before it knows what is closed now. So what is open again, with this run or since the last one,
// is queued after that, once. And the list is made when every row has its stamp: without it a page of several sections proves nothing, and the run would close pages of the owner.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { oldRun, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod, PAGE = 'ψ/memory/learnings/2026-12-05_harbor.md', PRIVATE = process.env.ORACLE_PRIVATE_SPACES!;
const pageAt = (file: string, ...words: string[]) => write(file, `# Harbor\n\n${words.map((word) => `## About ${word}\n\n${longText(word)}\n`).join('\n')}`);
const page = (...words: string[]) => pageAt(PAGE, ...words);
const rows = (file = PAGE) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(file) as Array<{ id: string }>).map(({ id }) => id);
const closed = () => [...closedAmong(sqlite, rows())].sort();
const waiting = (file = PAGE) => { const on = new Set((sqlite.query("SELECT doc_id AS id FROM indexing_jobs WHERE status = 'pending'").all() as Array<{ id: string }>).map(({ id }) => id)); return rows(file).filter((id) => on.has(id)); };
/** An embedder was there: every job is done, that of a closed row was ended without a vector (src/indexer/jobs-claim.ts). */
const embedded = () => { const shut = new Set(closed()); for (const id of rows()) sqlite.query('UPDATE indexing_jobs SET status = ? WHERE doc_id = ?').run(shut.has(id) ? 'failed' : 'done', id); };
beforeEach(() => { clear(); oldNote('learning_2026-12-03_mossgate', longText('mossgate')); for (const n of [1, 2, 3, 4]) write(`ψ/memory/learnings/2026-11-0${n}_bread.md`, `# Bread ${n}\n\n${longText(`bread${n}`)}\n`); });

/** An older build stored a page with the words of a private note in one section; this one closes it, and its jobs end without a vector. */
async function closedPage() {
  delete process.env.ORACLE_PRIVATE_SPACES;
  try { page('mossgate', 'ferries'); await reindex(); } finally { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; }
  refreshClosed(sqlite, repoRoot);
  expect([rows().length > 2, closed()]).toEqual([true, rows()]);
  embedded();
  await reindex();
  expect([closed(), waiting()]).toEqual([rows(), []]);
}
test('with the words of the note taken out of it the page is open, and every section waits for its vector, the one that did not change too', async () => {
  await closedPage();
  sqlite.exec("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) SELECT 'before-' || id, doc_id, model_key, collection, 'done', 1, 0 FROM indexing_jobs"); // of other words, from before those
  page('lanterns', 'ferries'); await reindex();
  expect([rows().length > 2, closed(), waiting()]).toEqual([true, [], rows()]);
});

test('the note is gone, and a list the server makes opens the page: the next run gives it the jobs it never had, and the one after that none', async () => {
  await closedPage();
  sqlite.exec("DELETE FROM oracle_documents WHERE tenant_id = 'relic'"); sqlite.exec('DELETE FROM oracle_fts WHERE id NOT IN (SELECT id FROM oracle_documents)');
  fs.unlinkSync(path.join(repoRoot, fileOf('learning_2026-12-03_mossgate')));
  refreshClosed(sqlite, repoRoot);
  expect([closed(), waiting()]).toEqual([[], []]);
  await reindex();
  expect([closed(), waiting()]).toEqual([[], rows()]);
  embedded(); await reindex();
  expect(waiting()).toEqual([]);
});

test('a page an old run of a private space read after the owner\'s: he edits all of it, and it is open after his run, with a job for each section', async () => {
  page('ferries', 'lanterns'); await oldRun('default'); await Bun.sleep(5); await oldRun('relic');
  refreshClosed(sqlite, repoRoot);
  expect([rows().length > 2, closed()]).toEqual([true, []]);
  embedded();
  page('anchors', 'pilots'); await reindex();
  expect([rows().length > 2, closed(), waiting()]).toEqual([true, [], rows()]);
});

test('the same page in two vaults, read in two places: of the rows that open, those marked as copies of the other one wait for no vector', async () => {
  const [first, copy] = ['one', 'two'].map((repo) => `github.com/acme/${repo}/${PAGE}`) as [string, string], place = path.join(repoRoot, '..', 'other-place'), all = () => [...rows(first), ...rows(copy)];
  const both = async (...words: string[]) => {
    pageAt(first, ...words); await reindex();
    pageAt(path.relative(repoRoot, path.join(place, copy)), ...words); await runWithTenant(undefined, () => runOracleReindex({ repoRoot: place, append: true, backup: false }));
  };
  delete process.env.ORACLE_PRIVATE_SPACES;
  try { await both('mossgate', 'ferries'); } finally { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; }
  refreshClosed(sqlite, repoRoot);
  expect([rows(first).length > 2, rows(copy).length, closedAmong(sqlite, all()).size]).toEqual([true, rows(first).length, all().length]);
  sqlite.exec('DELETE FROM indexing_jobs');
  await both('lanterns', 'ferries');
  const marked = new Set((sqlite.query('SELECT id FROM oracle_documents WHERE superseded_by IS NOT NULL').all() as Array<{ id: string }>).map(({ id }) => id)); // the first piece of a section has the name of its page before it
  expect([closedAmong(sqlite, all()).size, marked.size, waiting(first), waiting(copy)]).toEqual([0, 4, rows(first), rows(copy).filter((id) => !marked.has(id))]);
});
