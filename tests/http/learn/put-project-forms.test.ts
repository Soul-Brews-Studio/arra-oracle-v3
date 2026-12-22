// PUT /api/learn/:id: `project` is read the way POST /api/learn reads it. A local path and a GitHub URL with a trailing
// slash are taken and stored as `github.com/owner/repo`; a line break at the end is 400 and the row keeps its project.
import { expect, test } from 'bun:test';
import { dbMod, postLearn, putLearn } from './_note-file-kit.ts';

const projectOf = (id: string) => (dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(id) as { project: string | null }).project;

test.each([['/Users/n/Code/github.com/O/R', 'github.com/o/r'], ['https://github.com/O/R/', 'github.com/o/r'], ['Owner/Repo', 'github.com/owner/repo'], ['/some/local/path/', 'some/local/path']])(
  'project %p is stored as %p', async (project, stored) => {
    const made = await postLearn({ pattern: `a note for ${project}` });
    const res = await putLearn(made.body.id, { project }, 'default');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(projectOf(made.body.id)).toBe(stored);
  });

test('a project that ends or starts with a line break is 400 and the row keeps its project', async () => {
  const made = await postLearn({ pattern: 'a note that keeps its project', project: 'owner/kept' });
  for (const project of ['a/b\n', '\na/b', 'a/b\u2028']) {
    const res = await putLearn(made.body.id, { project }, 'default');
    expect(res.status, JSON.stringify(project)).toBe(400);
    expect(res.body.error).toContain('Invalid project');
  }
  expect(projectOf(made.body.id)).toBe('github.com/owner/kept');
});
