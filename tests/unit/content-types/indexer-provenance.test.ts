import { afterAll, beforeAll, expect, test } from 'bun:test';
import os from 'node:os';
import { tierHarness } from '@tests/http/tiers/_harness.ts';
import { DECISION_NOTE } from './_kit.ts';
import { fieldsOf, indexNote, rowOf } from './_index.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
beforeAll(async () => { h = await tierHarness('ct-index'); });
afterAll(() => h.restore());

test('indexing a note of a known type fills the provenance columns and node_field from the frontmatter', async () => {
  const [id] = await indexNote(h, '2026-12-20_decision.md', DECISION_NOTE);
  const row = rowOf(h, id);
  expect(row).toMatchObject({
    type: 'decision', tier: 'resonance', source_kind: 'file', said_by: 'nat', posted_by: 'boy', room: 'general',
    said_at: Date.parse('2026-12-01'), machine: os.hostname().split('.')[0], created_by: 'indexer', source_file: 'ψ/memory/learnings/2026-12-20_decision.md',
  });
  expect(fieldsOf(h, id)).toEqual([
    { field: 'decided_by', delta: 0, value_text: 'nat', value_num: null },
    { field: 'decided_by', delta: 1, value_text: 'boy', value_num: null },
    { field: 'replaces', delta: 0, value_text: 'decision_old', value_num: null },
    { field: 'status', delta: 0, value_text: 'accepted', value_num: null },
  ]);
});

test('`author` and `date` stand in for said_by and said_at; a note with none leaves the columns null and writes no node_field rows', async () => {
  const [a] = await indexNote(h, 'a.md', '---\ntitle: A\nauthor: oracle-x\ndate: 2026-11-02\n---\nbody a');
  expect(rowOf(h, a)).toMatchObject({ said_by: 'oracle-x', said_at: Date.parse('2026-11-02'), source_kind: 'file' });
  const [b] = await indexNote(h, 'b.md', 'plain note with no frontmatter');
  expect(rowOf(h, b)).toMatchObject({ said_by: null, said_at: null, posted_by: null, room: null, source_kind: 'file', type: 'learning' });
  expect(fieldsOf(h, b)).toEqual([]);
});

test('frontmatter `ingested_by` sets created_by', async () => {
  const [id] = await indexNote(h, 'c.md', '---\ningested_by: webhook-7\n---\nbody c');
  expect(rowOf(h, id).created_by).toBe('webhook-7');
});
