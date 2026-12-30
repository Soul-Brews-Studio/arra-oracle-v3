// POST /api/learn: a `sourceFile` whose name the file system cannot hold (a part that is too long, a folder that is
// already a file) is 400 'Invalid learning sourceFile'. The answer names no path of the server, and no row is written.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { as, postLearn, repoRoot, root, rows } from './_note-file-kit.ts';

fs.writeFileSync(path.join(repoRoot, 'ψ', 'memory', 'file.md'), 'a note that is a file');

test.each([`ψ/memory/learnings/${'n'.repeat(300)}.md`, `ψ/memory/${'d'.repeat(300)}/x.md`, 'ψ/memory/file.md/x.md', 'ψ/memory/file.md/deeper/x.md'])(
  'sourceFile case %# is 400 with no server path in the answer', async (sourceFile) => {
    const before = rows();
    const res = await postLearn({ pattern: 'a note with a name that cannot be', sourceFile }, as('maple'));
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid learning sourceFile' });
    expect(JSON.stringify(res.body)).not.toContain(root);
    expect(rows()).toBe(before);
    expect(fs.readFileSync(path.join(repoRoot, 'ψ', 'memory', 'file.md'), 'utf-8')).toBe('a note that is a file');
  });
