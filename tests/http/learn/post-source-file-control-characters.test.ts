// POST /api/learn: a `sourceFile` holds no control character, also not first or last (U+0085, U+2028 and U+2029
// included). 400, nothing written.
import { expect, test } from 'bun:test';
import { as, postLearn, rows, tree } from './_note-file-kit.ts';

test.each(['ψ/memory/learnings/a.md\n', '\nψ/memory/learnings/a.md', 'ψ/memory/learnings/a.md\t', 'ψ/memory/learnings/a\u0085b.md', 'ψ/memory/learnings/a\u2028b.md', 'ψ/memory/learnings/a.md\u2029', 'ψ/memory/lear\nnings/a.md'])(
  'a sourceFile with a control character (case %#) is 400 and nothing is written', async (sourceFile) => {
    const before = { tree: tree(), rows: rows() };
    const res = await postLearn({ pattern: 'a note with a control character in its file name', sourceFile }, as('maple'));
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.error).toBe('Invalid learning sourceFile');
    expect({ tree: tree(), rows: rows() }).toEqual(before);
  });
