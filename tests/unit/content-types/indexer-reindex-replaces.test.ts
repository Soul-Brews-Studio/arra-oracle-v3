import { afterAll, beforeAll, expect, test } from 'bun:test';
import { tierHarness } from '@tests/http/tiers/_harness.ts';
import { DECISION_NOTE } from './_kit.ts';
import { fieldsOf, indexNote, rowOf } from './_index.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
beforeAll(async () => { h = await tierHarness('ct-reindex'); });
afterAll(() => h.restore());

test('re-indexing a changed note replaces its node_field rows and provenance (the file is the truth)', async () => {
  const [id] = await indexNote(h, 'd.md', DECISION_NOTE);
  expect(fieldsOf(h, id)).toHaveLength(4);
  await indexNote(h, 'd.md', DECISION_NOTE.replace('decided_by: [nat, boy]', 'decided_by: [nat]').replace('status: accepted', 'status: rejected').replace('replaces: decision_old\n', '').replace('said_by: nat', 'said_by: boy'));
  expect(fieldsOf(h, id).map((f) => `${f.field}.${f.delta}=${f.value_text}`)).toEqual(['decided_by.0=nat', 'status.0=rejected']);
  expect(rowOf(h, id).said_by).toBe('boy');
});

test('deleting a document removes its node_field rows (cascade)', async () => {
  const [id] = await indexNote(h, 'e.md', DECISION_NOTE);
  expect(fieldsOf(h, id).length).toBeGreaterThan(0);
  h.sqlite.prepare('DELETE FROM oracle_documents WHERE id = ?').run(id);
  expect(fieldsOf(h, id)).toEqual([]);
});
