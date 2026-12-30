// PUT /api/learn/:id: a `project` that is not a project name is 400 and the row keeps its project. A project change
// never moves the file: only the column changes.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const handler = createTenantFetch((request) => learnRoutes.handle(request));

const put = async (id: string, body: unknown) => {
  const res = await handler(new Request(`http://local/api/learn/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() as any };
};
const rowOf = (id: string) => dbMod.sqlite.prepare('SELECT project, source_file, concepts FROM oracle_documents WHERE id = ?').get(id) as { project: string | null; source_file: string; concepts: string };

test('an unsafe project is 400 and changes nothing on the row', async () => {
  const made = await postLearn({ pattern: 'a note to retarget', project: 'owner/repo', concepts: ['kept'] });
  const before = rowOf(made.body.id);
  for (const project of ['../..', 'github.com/../..', 'own\\er/repo', 'owner/re\u0000po', 'a//b', `owner/${'r'.repeat(300)}`]) {
    const res = await put(made.body.id, { project, concepts: ['changed'] });
    expect(res.status, JSON.stringify(project)).toBe(400);
    expect(res.body.error).toContain('Invalid project');
    expect(rowOf(made.body.id)).toEqual(before);
  }
});

test('a plain project is stored lowercased and the file stays where it is', async () => {
  const made = await postLearn({ pattern: 'a note to move between projects' });
  const before = rowOf(made.body.id);
  const res = await put(made.body.id, { project: 'GitLab.com/X/Y' });
  expect(res.status).toBe(200);
  expect(rowOf(made.body.id)).toEqual({ ...before, project: 'gitlab.com/x/y' });
  expect((await put(made.body.id, { project: null })).status).toBe(200);
  expect(rowOf(made.body.id).project).toBeNull();
});
