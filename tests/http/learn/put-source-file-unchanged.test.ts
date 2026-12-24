// PUT /api/learn/:id: a client that reads a row and sends it back with one field changed sends the row's own
// `sourceFile` too. The unchanged value is taken as it is and the column is left alone, whatever form the stored path has
// (a vault note's path starts with its project). A different value still follows the sourceFile rule.
import { expect, test } from 'bun:test';
import { dbMod, fileOf, postLearn, putLearn } from './_note-file-kit.ts';

const STORED = 'github.com/o/r/ψ/memory/learnings/2026-12-22_x.md';

test('the row\'s own sourceFile sent back is 200 and the column keeps its value', async () => {
  const made = await postLearn({ pattern: 'a note that round-trips' }, { 'x-oracle-tenant': 'maple' });
  dbMod.sqlite.prepare('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(STORED, made.body.id);
  const res = await putLearn(made.body.id, { concepts: ['c'], sourceFile: STORED });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.concepts).toEqual(['c']);
  expect(fileOf(made.body.id)).toBe(STORED);
});

test('another value of the same form is still 400 and the column keeps its value', async () => {
  const made = await postLearn({ pattern: 'a note that stays put' }, { 'x-oracle-tenant': 'maple' });
  dbMod.sqlite.prepare('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(STORED.replace('_x', '_y'), made.body.id);
  const res = await putLearn(made.body.id, { sourceFile: STORED.replace('_x', '_z') });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('Invalid learning sourceFile');
  expect(fileOf(made.body.id)).toBe(STORED.replace('_x', '_y'));
});
