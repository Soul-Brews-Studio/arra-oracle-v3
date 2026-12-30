// POST /api/learn with no `sourceFile`: the note goes to the server's own folder ψ/memory/learnings, whatever that
// folder is. Here the operator made it a link to a folder elsewhere on the disk: the note is written through it and the
// row is stored, with or without a chosen id.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, postLearn, repoRoot, root } from './_note-file-kit.ts';

const moved = path.join(root, 'moved-learnings');
fs.renameSync(path.join(repoRoot, 'ψ', 'memory', 'learnings'), moved);
fs.symlinkSync(moved, path.join(repoRoot, 'ψ', 'memory', 'learnings'));
const stored = (id: string) => dbMod.sqlite.prepare('SELECT source_file, project, created_by, tenant_id FROM oracle_documents WHERE id = ?').get(id);

test('a plain POST is 200: the file is in the linked folder and the row is stored', async () => {
  const res = await postLearn({ pattern: 'A note for the linked default folder.', project: 'Owner/Repo' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toMatch(/^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_a-note-for-the-linked-default-folder\.md$/);
  expect(fs.readFileSync(path.join(moved, path.basename(res.body.file)), 'utf-8')).toContain('A note for the linked default folder.');
  expect(stored(res.body.id)).toEqual({ source_file: res.body.file, project: 'owner/repo', created_by: 'oracle_learn', tenant_id: 'default' });
});

test('a POST with a chosen id is 200 too, in the same folder', async () => {
  const res = await postLearn({ pattern: 'A note with a chosen id.', id: 'chosen-id' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body).toMatchObject({ id: 'chosen-id', file: 'ψ/memory/learnings/chosen-id.md' });
  expect(fs.readFileSync(path.join(moved, 'chosen-id.md'), 'utf-8')).toContain('A note with a chosen id.');
});

test('a second note with the same words gets the next free name in the linked folder', async () => {
  const res = await postLearn({ pattern: 'A note for the linked default folder.' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(fs.readdirSync(moved).sort()).toContain(path.basename(res.body.file));
  expect(path.basename(res.body.file)).toEndWith('-2.md');
});
