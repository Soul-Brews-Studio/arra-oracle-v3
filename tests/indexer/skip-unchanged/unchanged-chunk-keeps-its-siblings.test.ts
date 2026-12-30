/** Only one section of a file changed: the unchanged section is still current, so the source's other chunks are not superseded. */
import { afterEach, expect, test } from 'bun:test';
import { idsOf, makeHarness, pause, restoreHarness, rows, runIndex, TWO_SECTIONS, writeLearning } from './support.ts';

afterEach(restoreHarness);

test('editing the second section leaves the first (skipped) section active, not superseded by the written one', async () => {
  const h = makeHarness('siblings');
  writeLearning(h, '2026-12-03_two.md', TWO_SECTIONS);
  await runIndex(h);
  await pause();
  writeLearning(h, '2026-12-03_two.md', TWO_SECTIONS.replace('keeps rows', 'keeps many more rows'));
  await runIndex(h);

  const states = rows<{ id: string; superseded_by: string | null; superseded_reason: string | null }>(h.dbPath, 'SELECT id, superseded_by, superseded_reason FROM oracle_documents ORDER BY id');
  expect(states.map((r) => r.id)).toEqual(idsOf(h, '2026-12-03_two.md'));
  expect(states.length).toBe(2);
  expect(states.every((r) => r.superseded_by === null && r.superseded_reason === null)).toBe(true);
}, 60_000);
