// POST /api/learn: every form of `project` the oracle_learn tool takes is taken here too and stored the same way. A form
// that names a GitHub repo is stored as `github.com/owner/repo`; any other plain name is stored as it is, lowercased,
// without the `/` a local path starts or ends with. The row and the log line hold the same value.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';

const STORED: Array<[string, string]> = [
  ['owner/repo', 'github.com/owner/repo'], ['github.com/Owner/Repo', 'github.com/owner/repo'], ['https://github.com/Owner/Repo', 'github.com/owner/repo'],
  ['https://github.com/Owner/Repo/', 'github.com/owner/repo'], ['/Users/n/Code/github.com/O/R', 'github.com/o/r'], ['/Users/n/Code/github.com/O/R/', 'github.com/o/r'],
  ['/home/n/ghq/github.com/O/R', 'github.com/o/r'], ['/owner/repo', 'owner/repo'], ['owner/repo/', 'owner/repo'], ['  owner/repo  ', 'github.com/owner/repo'],
  ['crew/x', 'github.com/crew/x'], ['owner/..hidden', 'github.com/owner/..hidden'], ['owner/a..b', 'github.com/owner/a..b'], ['owner/.github', 'github.com/owner/.github'],
  ['owner/โปรเจกต์', 'github.com/owner/โปรเจกต์'], ['my-project', 'my-project'], ['gitlab.com/X/Y', 'gitlab.com/x/y'], ['Arra Oracle', 'arra oracle'], ['/some/local/path/', 'some/local/path'],
];

test.each(STORED)('project %p is stored as %p', async (project, stored) => {
  const res = await postLearn({ pattern: `kept project ${project}`, project });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const row = dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(res.body.id) as { project: string };
  const log = dbMod.sqlite.prepare('SELECT project FROM learn_log WHERE document_id = ?').get(res.body.id) as { project: string };
  expect(row.project).toBe(stored);
  expect(log.project).toBe(stored);
});

test('no project and a null project stay NULL', async () => {
  for (const body of [{ pattern: 'no project at all' }, { pattern: 'a null project', project: null }]) {
    const res = await postLearn(body);
    expect(res.status).toBe(200);
    expect((dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(res.body.id) as { project: string | null }).project).toBeNull();
  }
});
