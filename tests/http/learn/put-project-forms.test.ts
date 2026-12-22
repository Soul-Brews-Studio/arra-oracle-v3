// PUT /api/learn/:id: `project` is judged the way POST /api/learn judges it and stored the same way, the value as
// sent, lowercased. A line break at the end is 400 and the row keeps its project.
import { expect, test } from 'bun:test';
import { dbMod, postLearn, putLearn } from './_note-file-kit.ts';

const projectOf = (id: string) => (dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(id) as { project: string | null }).project;

test.each(['/Users/n/Code/github.com/O/R', 'https://github.com/O/R/', 'Owner/Repo', '/some/local/path/', 'github.com/Owner', 'my-project'])(
  'project %p is stored as sent, lowercased', async (project) => {
    const made = await postLearn({ pattern: `a note for ${project}` });
    const res = await putLearn(made.body.id, { project }, 'default');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(projectOf(made.body.id)).toBe(project.toLowerCase());
  });

test('a null project clears the column', async () => {
  const made = await postLearn({ pattern: 'a note that loses its project', project: 'owner/gone' });
  expect((await putLearn(made.body.id, { project: null }, 'default')).status).toBe(200);
  expect(projectOf(made.body.id)).toBeNull();
});

test('a project that ends or starts with a line break is 400 and the row keeps its project', async () => {
  const made = await postLearn({ pattern: 'a note that keeps its project', project: 'owner/kept' });
  for (const project of ['a/b\n', '\na/b', 'a/b\u2028']) {
    const res = await putLearn(made.body.id, { project }, 'default');
    expect(res.status, JSON.stringify(project)).toBe(400);
    expect(res.body.error).toContain('Invalid project');
  }
  expect(projectOf(made.body.id)).toBe('owner/kept');
});
