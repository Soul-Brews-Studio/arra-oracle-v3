// POST /api/learn: a chosen `id` never starts with a dot (its file would be a dot-led name, which is no note). The
// answer is 400 'Invalid learning id' and nothing is written. A dot inside an id is fine.
import { expect, test } from 'bun:test';
import { postLearn, rows, tree } from './_note-file-kit.ts';

test.each(['.foo', '.git', '.', '..', '...', '.a.b'])('id %p is 400 Invalid learning id and nothing is written', async (id) => {
  const before = { tree: tree(), rows: rows() };
  const res = await postLearn({ pattern: 'a note with a dot-led id', id });
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.error).toBe('Invalid learning id');
  expect({ tree: tree(), rows: rows() }).toEqual(before);
});

test('an id with a dot inside is kept', async () => {
  const res = await postLearn({ pattern: 'a note with a dotted id', id: 'v1.2_note' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body).toMatchObject({ id: 'v1.2_note', file: 'ψ/memory/learnings/v1.2_note.md' });
});
