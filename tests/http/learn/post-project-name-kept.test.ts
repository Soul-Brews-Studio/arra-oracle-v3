// POST /api/learn: every plain project name in use is stored as before, lowercased, in the row and in the log.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';

const KEPT = ['owner/repo', 'github.com/Owner/Repo', 'https://github.com/Owner/Repo', 'git@github.com:owner/repo.git', 'my-project',
  'gitlab.com/x/y', 'crew/x', 'owner/..hidden', 'owner/a..b', 'owner/.github', 'Arra Oracle', 'owner/โปรเจกต์'];

test.each(KEPT)('project %p is stored lowercased', async (project) => {
  const res = await postLearn({ pattern: `kept project ${project}`, project });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const row = dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(res.body.id) as { project: string };
  const log = dbMod.sqlite.prepare('SELECT project FROM learn_log WHERE document_id = ?').get(res.body.id) as { project: string };
  expect(row.project).toBe(project.toLowerCase());
  expect(log.project).toBe(project.toLowerCase());
});

test('no project and a null project stay NULL', async () => {
  for (const body of [{ pattern: 'no project at all' }, { pattern: 'a null project', project: null }]) {
    const res = await postLearn(body);
    expect(res.status).toBe(200);
    expect((dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(res.body.id) as { project: string | null }).project).toBeNull();
  }
});
