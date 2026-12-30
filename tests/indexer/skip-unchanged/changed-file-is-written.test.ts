/** A file that changed is written again; the files next to it are not touched, and only the changed chunk gets a new job. */
import { afterEach, expect, test } from 'bun:test';
import { doc, exec, idsOf, makeHarness, pause, restoreHarness, rows, runIndex, state, writeCollections, writeLearning, writeVault } from './support.ts';

afterEach(restoreHarness);

test('an edited file is rewritten (row, FTS, hash, one new job); its neighbours stay as they were', async () => {
  const h = makeHarness('changed');
  writeCollections(h, { m1: true });
  writeVault(h);
  await runIndex(h);
  exec(h.dbPath, "UPDATE indexing_jobs SET status = 'done'"); // the worker finished: a new job can only come from a write
  const before = state(h);

  await pause();
  writeLearning(h, '2026-12-01_alpha.md', '# Alpha\n\nAlpha was edited: it now talks about the vault and pointers.\n');
  await runIndex(h);

  const [alphaId] = idsOf(h, '2026-12-01_alpha.md');
  const alpha = doc(h, alphaId) as any;
  const alphaBefore = before.docs.find((d: any) => d.id === alphaId) as any;
  expect(alpha.indexed_at).toBeGreaterThan(alphaBefore.indexed_at);
  expect(alpha.index_hash).not.toBe(alphaBefore.index_hash);
  expect(alpha.index_hash).toMatch(/^sha256:/);
  expect((rows(h.dbPath, `SELECT content FROM oracle_fts WHERE id = '${alphaId}'`)[0] as any).content).toContain('was edited');
  for (const other of before.docs.filter((d: any) => d.id !== alphaId)) expect(doc(h, (other as any).id)).toEqual(other as any);
  const pending = rows<{ doc_id: string }>(h.dbPath, "SELECT doc_id FROM indexing_jobs WHERE status = 'pending'");
  expect(pending.map((j) => j.doc_id)).toEqual([alphaId]);
}, 60_000);
