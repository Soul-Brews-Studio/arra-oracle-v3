// POST /api/learn with no `sourceFile`, on a server whose ψ/memory is a link to a folder elsewhere on the disk (the
// operator's own layout): the note is written to ψ/memory/learnings through the link and the row is stored.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, postLearn, repoRoot, root } from './_note-file-kit.ts';

const moved = path.join(root, 'moved-memory');
fs.renameSync(path.join(repoRoot, 'ψ', 'memory'), moved);
fs.symlinkSync(moved, path.join(repoRoot, 'ψ', 'memory'));

test('a plain POST is 200: the file is in the linked folder and the row is stored', async () => {
  const res = await postLearn({ pattern: 'A note for the linked memory folder.' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toMatch(/^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/);
  expect(fs.readFileSync(path.join(moved, 'learnings', path.basename(res.body.file)), 'utf-8')).toContain('A note for the linked memory folder.');
  expect(dbMod.sqlite.prepare('SELECT source_file, tenant_id FROM oracle_documents WHERE id = ?').get(res.body.id)).toEqual({ source_file: res.body.file, tenant_id: 'default' });
});
