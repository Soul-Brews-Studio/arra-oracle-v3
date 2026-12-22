// POST and PUT /api/learn: a `sourceFile` in another space's folder is refused as that space's, however the folder is
// spelled: the name is compared after Unicode compatibility folding and case folding, and the file is judged where it
// would really be on disk. Nothing is written into the other space's folder.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { as, fileOf, postLearn, putLearn, repoRoot, rows, tree } from './_note-file-kit.ts';

const inbox = path.join(repoRoot, 'ψ', 'tenants', 'cedar', 'inbox');
fs.mkdirSync(inbox, { recursive: true });
fs.symlinkSync(inbox, path.join(repoRoot, 'ψ', 'memory', 'alias')); // a second name for the same folder

const SPELLINGS = [
  'ψ/tenants/cedar/inbox/c.md', 'ψ/TENANTS/cedar/inbox/c.md', 'ψ/tenant\u017f/cedar/inbox/c.md', 'ψ/TENANT\u017f/CEDAR/inbox/c.md',
  'ψ/\uff54enants/cedar/inbox/c.md', 'ψ/tenant\u017f/cedar/new/c.md', 'ψ/memory/alias/c.md',
];

test.each(SPELLINGS)('another space\'s folder (spelling %#) is refused on create and nothing is written', async (sourceFile) => {
  const before = { tree: tree(), rows: rows() };
  const res = await postLearn({ pattern: 'not mine to place', sourceFile }, as('maple'));
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.error).toContain('another space');
  expect({ tree: tree(), rows: rows() }).toEqual(before);
  expect(fs.readdirSync(inbox)).toEqual([]);
});

test.each(SPELLINGS)('another space\'s folder (spelling %#) is refused on update and the row keeps its file', async (sourceFile) => {
  const made = await postLearn({ pattern: `mine ${sourceFile}` }, as('maple'));
  const before = fileOf(made.body.id);
  const res = await putLearn(made.body.id, { sourceFile });
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.error).toContain('another space');
  expect(fileOf(made.body.id)).toBe(before);
});
