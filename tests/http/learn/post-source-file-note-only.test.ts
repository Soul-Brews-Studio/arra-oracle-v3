// POST /api/learn: a `sourceFile` names a note, a `.md` file under ψ/memory/ with no dot-led segment. Anything else is
// 400 before anything is written: no file, no folder, no row.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { as, postLearn, repoRoot, rows, tree } from './_note-file-kit.ts';

fs.mkdirSync(path.join(repoRoot, '.git', 'hooks'), { recursive: true });
fs.mkdirSync(path.join(repoRoot, 'src'), { recursive: true });

const REFUSED = [
  '.git/hooks/post-commit', '.gitattributes', 'src/planted.ts', 'src/planted.md', 'planted.md', 'README.md',
  'github.com/other/proj/ψ/memory/learnings/p.md', 'tenants/cedar/oracle.db', 'ψ/planted.md', 'ψ/inbox/planted.md',
  'ψ/memory/learnings/planted', 'ψ/memory/learnings/planted.txt', 'ψ/memory/learnings/planted.md/', 'ψ/memory/.hidden/planted.md',
  'ψ/memory/learnings/.planted.md', 'ψ/memory/.md', 'ψ/memory', 'ψ/memory/learnings/plan\nted.md', 'ψ/memory/learnings/plan\u0007ted.md',
];

test.each(REFUSED)('a sourceFile that is not a note under ψ/memory (case %#) is 400 and nothing is written', async (sourceFile) => {
  const before = { tree: tree(), rows: rows() };
  for (const headers of [as('maple'), {}]) {
    const res = await postLearn({ pattern: 'a note for a refused file', sourceFile }, headers);
    expect(res.status, `${JSON.stringify(sourceFile)} ${JSON.stringify(res.body)}`).toBe(400);
    expect(res.body.error).toBe('Invalid learning sourceFile');
  }
  expect({ tree: tree(), rows: rows() }).toEqual(before);
});

test.each(['ψ/memory/learnings/kept.md', 'ψ/memory/kept.md', 'ψ/memory/session-summaries/maple/kept.md', 'ψ/memory/learnings/v1.2_kept.md'])(
  'a note under ψ/memory (case %#) is written where it says', async (sourceFile) => {
    const res = await postLearn({ pattern: 'a note for a kept file', sourceFile }, as('maple'));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.file).toBe(sourceFile);
    expect(fs.existsSync(path.join(repoRoot, sourceFile))).toBe(true);
  });
