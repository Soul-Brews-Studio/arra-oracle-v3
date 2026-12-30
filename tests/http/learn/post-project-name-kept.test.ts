// POST /api/learn: every form of `project` the oracle_learn tool takes is taken here too, and the route stores what it
// always stored: the value as sent, lowercased. Only the spaces around it are left out, and a blank value is NULL. The
// row and the log line hold the same value.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';

const SENT = ['owner/repo', 'github.com/Owner/Repo', 'https://github.com/Owner/Repo', 'https://github.com/Owner/Repo/', 'https://github.com/Owner/Repo.git', '/Users/n/Code/github.com/O/R',
  '/Users/n/Code/github.com/O/R/', '/home/n/ghq/github.com/O/R', '/owner/repo', 'owner/repo/', 'crew/x', 'owner/..hidden', 'owner/a..b', 'owner/.github', 'owner/โปรเจกต์', 'my-project',
  'gitlab.com/X/Y', 'Arra Oracle', '/some/local/path/', 'github.com/Owner', 'gitlab.com/x', 'git@github.com:O/R.git', 'C:/Users/n/ghq/github.com/O/R', 'https://git.acme.io/Team/App'];
const projects = (id: string) => ({
  row: (dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(id) as { project: string | null }).project,
  log: (dbMod.sqlite.prepare('SELECT project FROM learn_log WHERE document_id = ?').get(id) as { project: string | null }).project,
});

test.each(SENT)('project %p is stored as sent, lowercased', async (project) => {
  const res = await postLearn({ pattern: `kept project ${project}`, project });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(projects(res.body.id)).toEqual({ row: project.toLowerCase(), log: project.toLowerCase() });
});

test('the spaces around a project are not stored', async () => {
  const res = await postLearn({ pattern: 'a project with spaces around it', project: '  Owner/Repo  ' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(projects(res.body.id)).toEqual({ row: 'owner/repo', log: 'owner/repo' });
});

test('no project and a null project stay NULL', async () => {
  for (const body of [{ pattern: 'no project at all' }, { pattern: 'a null project', project: null }]) {
    const res = await postLearn(body);
    expect(res.status).toBe(200);
    expect(projects(res.body.id).row).toBeNull();
  }
});
