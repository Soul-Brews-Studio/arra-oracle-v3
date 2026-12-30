// PUT /api/learn/:id: the same rule for `sourceFile` as POST. A value that is not a note under ψ/memory/ is 400 and the
// row keeps its file.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { as, fileOf, postLearn, putLearn, repoRoot, tree } from './_note-file-kit.ts';

fs.mkdirSync(path.join(repoRoot, 'src'), { recursive: true });
fs.writeFileSync(path.join(repoRoot, 'src', 'present.ts'), 'export {};\n');
fs.writeFileSync(path.join(repoRoot, 'present.md'), 'a file at the root\n');

test.each(['src/present.ts', 'present.md', '.gitattributes', 'ψ/inbox/x.md', 'ψ/memory/learnings/x.txt', 'ψ/memory/.hidden/x.md'])(
  'a sourceFile that is not a note under ψ/memory (case %#) is 400 and the row keeps its file', async (sourceFile) => {
    const made = await postLearn({ pattern: `mine ${sourceFile}` }, as('maple'));
    const before = { file: fileOf(made.body.id), tree: tree() };
    const res = await putLearn(made.body.id, { sourceFile });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.error).toBe('Invalid learning sourceFile');
    expect({ file: fileOf(made.body.id), tree: tree() }).toEqual(before);
  });

test('a note under ψ/memory is accepted', async () => {
  const made = await postLearn({ pattern: 'mine, moved' }, as('maple'));
  const res = await putLearn(made.body.id, { sourceFile: 'ψ/memory/learnings/moved.md' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(fileOf(made.body.id)).toBe('ψ/memory/learnings/moved.md');
});
