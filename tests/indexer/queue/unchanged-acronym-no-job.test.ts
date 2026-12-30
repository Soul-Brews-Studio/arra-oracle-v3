/**
 * An unchanged document whose text carries an acronym (API, DB) queues no new job on a re-index.
 *
 * Storage keeps the acronym-enriched text; the old comparison set that against the raw text, so such a document
 * was "changed" on every run and, once its earlier job was done, got a fresh job per model each time.
 */
import { afterEach, expect, test } from 'bun:test';
import { enrichTextWithAcronyms } from '@/search/acronyms.ts';
import { exec, makeHarness, restoreHarness, rows, runIndex, writeCollections, writeLearning } from './support/harness.ts';

afterEach(restoreHarness);

const BODY = '# Notes\n\nThe API talks to the DB over a plain socket, nothing else.';

test('re-indexing the same text with an acronym in it adds no job', async () => {
  expect(enrichTextWithAcronyms(BODY)).not.toBe(BODY); // the precondition: storage text differs from the raw text
  const h = makeHarness('acronym');
  writeCollections(h, { alpha: true, beta: true });
  writeLearning(h, 'acronym.md', BODY);

  await runIndex(h);
  const first = rows<{ n: number }>(h.dbPath, 'SELECT COUNT(*) AS n FROM indexing_jobs')[0].n;
  expect(first).toBe(2);

  exec(h.dbPath, "UPDATE indexing_jobs SET status = 'done'"); // the daemon embedded them
  await runIndex(h);
  await runIndex(h);

  expect(rows<{ n: number }>(h.dbPath, 'SELECT COUNT(*) AS n FROM indexing_jobs')[0].n).toBe(first);
  expect(rows(h.dbPath, "SELECT 1 FROM indexing_jobs WHERE status = 'pending'")).toEqual([]);
});
