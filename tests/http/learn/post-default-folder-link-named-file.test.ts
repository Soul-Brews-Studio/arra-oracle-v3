// POST and PUT /api/learn on a server whose ψ/memory/learnings is a link to a folder elsewhere: a `sourceFile` the
// caller names is still judged by where it really is. A name inside the linked folder is 400 and nothing is written;
// a name in a real folder under ψ/memory is 200.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { as, fileOf, postLearn, putLearn, repoRoot, root, rows, tree } from './_note-file-kit.ts';

const moved = path.join(root, 'moved-learnings');
fs.renameSync(path.join(repoRoot, 'ψ', 'memory', 'learnings'), moved);
fs.symlinkSync(moved, path.join(repoRoot, 'ψ', 'memory', 'learnings'));

test('a named file inside the linked folder is 400 and nothing is written', async () => {
  const before = { tree: tree(), rows: rows() };
  const res = await postLearn({ pattern: 'a named note', sourceFile: 'ψ/memory/learnings/named.md' }, as('maple'));
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.error).toBe('Invalid learning sourceFile');
  expect({ tree: tree(), rows: rows() }).toEqual(before);
});

test('a named file in a real folder under ψ/memory is 200', async () => {
  const res = await postLearn({ pattern: 'a named note in a real folder', sourceFile: 'ψ/memory/notes/named.md' }, as('maple'));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(fs.readFileSync(path.join(repoRoot, 'ψ', 'memory', 'notes', 'named.md'), 'utf-8')).toContain('a named note in a real folder');
});

test('a PUT that names a file inside the linked folder is 400 and the row keeps its file', async () => {
  const made = await postLearn({ pattern: 'a note on the default path' }, as('maple'));
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const res = await putLearn(made.body.id, { sourceFile: 'ψ/memory/learnings/other.md' });
  expect(res.status).toBe(400);
  expect(fileOf(made.body.id)).toBe(made.body.file);
});

test('a PUT that sends back the row\'s own file in the linked folder is 200', async () => {
  const made = await postLearn({ pattern: 'a second note on the default path' }, as('maple'));
  const res = await putLearn(made.body.id, { sourceFile: made.body.file, concepts: ['kept'] });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(fileOf(made.body.id)).toBe(made.body.file);
});
