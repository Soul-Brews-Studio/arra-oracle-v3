// POST /api/learn with no `sourceFile`: when the server's own folder ψ/memory/learnings is not a folder inside its
// ψ/memory, the answer is one clear error at once, with or without a chosen id, and nothing is written. A named note
// elsewhere under ψ/memory still works.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { as, postLearn, repoRoot, root, rows, tree } from './_note-file-kit.ts';

const moved = path.join(root, 'moved-learnings');
fs.renameSync(path.join(repoRoot, 'ψ', 'memory', 'learnings'), moved);
fs.symlinkSync(moved, path.join(repoRoot, 'ψ', 'memory', 'learnings'));

test.each([{}, { id: 'chosen-id' }])('a plain POST (case %#) answers the folder error, not 409, and writes nothing', async (extra) => {
  const before = { tree: tree(), rows: rows() };
  const started = Date.now();
  const res = await postLearn({ pattern: 'a note for the default folder', ...extra }, as('maple'));
  expect(res.status, JSON.stringify(res.body)).toBe(500);
  expect(res.body.error).toContain('ψ/memory/learnings');
  expect(res.body.error).not.toContain(root);
  expect(Date.now() - started).toBeLessThan(1000);
  expect({ tree: tree(), rows: rows() }).toEqual(before);
});

test('a named note in another folder under ψ/memory is still written', async () => {
  const res = await postLearn({ pattern: 'a named note', sourceFile: 'ψ/memory/notes/named.md' }, as('maple'));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
});
