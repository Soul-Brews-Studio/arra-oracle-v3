// POST /api/learn: a `sourceFile` is judged where it would really be on disk. A folder under ψ/memory that is a link to
// somewhere else is not ψ/memory: 400, and nothing is written through the link. A ψ that is itself a link (the data
// dir's ψ points at the vault) is still ψ.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { as, postLearn, repoRoot, root, rows, tree } from './_note-file-kit.ts';

const elsewhere = path.join(root, 'elsewhere');
const store = path.join(root, 'store');
fs.mkdirSync(elsewhere, { recursive: true });
fs.mkdirSync(path.join(repoRoot, 'src'), { recursive: true });
// ψ moves to `store` and becomes a link, as a data dir's ψ is.
fs.renameSync(path.join(repoRoot, 'ψ'), store);
fs.symlinkSync(store, path.join(repoRoot, 'ψ'));
fs.symlinkSync(elsewhere, path.join(store, 'memory', 'link'));
fs.symlinkSync(path.join(repoRoot, 'src'), path.join(store, 'memory', 'code'));
fs.symlinkSync(path.join(root, 'not-there'), path.join(store, 'memory', 'dangling'));
fs.symlinkSync(path.join(store, 'memory', 'learnings'), path.join(store, 'memory', 'same'));

test.each(['ψ/memory/link/through.md', 'ψ/memory/code/through.md', 'ψ/memory/dangling/through.md', 'ψ/memory/dangling'])(
  'a folder that is a link out of ψ/memory (case %#) is 400 and nothing goes through it', async (sourceFile) => {
    const before = { tree: tree(), rows: rows() };
    const res = await postLearn({ pattern: 'not through a link', sourceFile }, as('maple'));
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.error).toBe('Invalid learning sourceFile');
    expect({ tree: tree(), rows: rows() }).toEqual(before);
    expect(fs.readdirSync(elsewhere)).toEqual([]);
  });

test('a ψ that is a link keeps working, with and without a named file', async () => {
  const named = await postLearn({ pattern: 'a named note', sourceFile: 'ψ/memory/learnings/named.md' }, as('maple'));
  expect(named.status, JSON.stringify(named.body)).toBe(200);
  expect(fs.existsSync(path.join(store, 'memory', 'learnings', 'named.md'))).toBe(true);
  const plain = await postLearn({ pattern: 'a plain note' }, as('maple'));
  expect(plain.status, JSON.stringify(plain.body)).toBe(200);
  expect(fs.existsSync(path.join(store, plain.body.file.replace(/^ψ\//, '')))).toBe(true);
});

test('a link that stays inside ψ/memory is still a note folder', async () => {
  const res = await postLearn({ pattern: 'through a link that stays', sourceFile: 'ψ/memory/same/kept.md' }, as('maple'));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(fs.existsSync(path.join(store, 'memory', 'learnings', 'kept.md'))).toBe(true);
});
