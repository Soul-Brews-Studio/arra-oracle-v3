// POST /api/research/note on a server whose ψ/memory/learnings is a link to a folder elsewhere on the disk (the
// operator's own layout): the note is written through the link and stored as a learning.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot, root, routesOf, row, textOf } from '@tests/_support/note-writers-kit.ts';

const moved = path.join(root, 'moved-learnings');
fs.renameSync(path.join(repoRoot, 'ψ', 'memory', 'learnings'), moved);
fs.symlinkSync(moved, path.join(repoRoot, 'ψ', 'memory', 'learnings'));
const { default: researchRoutes } = await import('@/routes/research/routes.gen.ts');
const call = routesOf(researchRoutes);

test('a research note is 200: the file is in the linked folder and the row is stored', async () => {
  const res = await call('POST', '/api/research/note', { title: 'Linked folder note', recommendation: 'Write through the link.', repo: 'Acme/Widgets' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toMatch(/^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/);
  expect(fs.readFileSync(path.join(moved, path.basename(res.body.file)), 'utf-8')).toContain('Write through the link.');
  expect(row(res.body.id)).toMatchObject({ type: 'learning', source_file: res.body.file, project: 'acme/widgets', created_by: 'oracle_learn', tenant_id: 'default' });
  expect(textOf(res.body.id)).toContain('Linked folder note');
});
