import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { tierHarness } from '@tests/http/tiers/_harness.ts';
import { fieldsOf, indexNote, rowOf } from './_index.ts';
import { ownerType } from './_kit.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
beforeAll(async () => { h = await tierHarness('ct-bad'); });
afterAll(() => h.restore());

test('a bad field value is skipped and counted in the log; the file is still indexed and the good fields kept', async () => {
  ownerType(h.root, 'review', { key: 'review', extends: 'memory', fields: { score: { kind: 'number', required: true }, link: { kind: 'url' }, verdict: { kind: 'term', vocabulary: 'decision-status' } } });
  const log = spyOn(console, 'log');
  try {
    const [id] = await indexNote(h, 'r.md', '---\ntype: review\nscore: high\nlink: https://example.com/x\nverdict: maybe\nsaid_at: not-a-date\n---\nbody');
    const row = rowOf(h, id);
    expect(row.type).toBe('review');
    expect(row.said_at).toBeNull();
    expect(fieldsOf(h, id)).toEqual([{ field: 'link', delta: 0, value_text: 'https://example.com/x', value_num: null }]);
    const line = log.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith('[content-types]'));
    expect(line).toContain('own fields written: 1');
    expect(line).toContain('skipped (bad value): 2');
    expect(line).toContain('unreadable said_at/date: 1');
  } finally { log.mockRestore(); }
});

test('a missing required own field is counted, not fatal', async () => {
  const log = spyOn(console, 'log');
  try {
    const [id] = await indexNote(h, 'r2.md', '---\ntype: review\nlink: https://example.com/y\n---\nbody');
    expect(rowOf(h, id).type).toBe('review');
    expect(log.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith('[content-types]'))).toContain('missing a required field: 1');
  } finally { log.mockRestore(); }
});

test('a type: that names no known type keeps today\'s behaviour (falls back to learning)', async () => {
  const [id] = await indexNote(h, 'r3.md', '---\ntype: nonsense\n---\nbody');
  expect(rowOf(h, id).type).toBe('learning');
});
