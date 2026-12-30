// POST /api/doc names a file it does not write. It may not be one another space has a row on; where a space is private, nor one
// that only a trace or the words of the file give to it.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { routesOf } from '@tests/_support/note-writers-kit.ts';
import { clear, fileOf, oldNote, oldTrace } from '@tests/_support/move-notes-kit.ts';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import routes from '@/routes/files/routes.gen.ts';

const ask = routesOf(routes as never);
let undo = () => {};
beforeEach(clear);
afterEach(() => { undo(); undo = () => {}; });
const post = async (id: string, source_file: string, space = 'cedar') =>
  (await ask('POST', '/api/doc', { id, type: 'learning', content: `words of ${id}`, source_file }, headersOf(space))).status;
const NOTE = 'learning_2026-12-04_owned';

test('with a private space: the file of a private note, and one another space has a row on, are refused; a free name is not', async () => {
  oldNote(NOTE);
  expect(await post('a', fileOf(NOTE))).toBe(400);
  const trace = 'ψ/memory/learnings/2026-12-05_trace-elm.md';
  oldTrace('elm', 'relic', [trace], { writes: trace }); // no row names it
  expect(await post('t', trace)).toBe(400);
  expect(await post('b', 'ψ/memory/learnings/free.md')).toBe(200);
  expect(await post('c', 'imported/same.md')).toBe(200);
  expect(await post('d', 'imported/same.md', 'default')).toBe(400); // cedar's now
});

test('without a private space the same: a file another space has a row on is refused', async () => {
  undo = setEnv({ ORACLE_PRIVATE_SPACES: undefined });
  oldNote(NOTE, undefined, 'default');
  expect(await post('a', fileOf(NOTE))).toBe(400);
  expect(await post('b', fileOf(NOTE), 'default')).toBe(200);
});
