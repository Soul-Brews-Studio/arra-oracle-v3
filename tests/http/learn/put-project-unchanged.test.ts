// PUT /api/learn/:id: a client that reads a row and sends it back whole sends the row's own `project` too. The unchanged
// value is no change: it is accepted and the column is left alone, whatever the stored value is, also one that a new
// write may not name. A different value still follows the project rule.
import { expect, test } from 'bun:test';
import { routesOf, row, seed } from '@tests/_support/note-writers-kit.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const call = routesOf(learnRoutes);
const OLD = ['a//b', 'c:\\users\\me\\proj', '../../x', 'a/b\n', `owner/${'r'.repeat(300)}`, 'Owner/Mixed-Case', ''];

test.each(OLD.map((project, n) => [n, project] as const))('a row whose stored project is case %i is sent back whole: 200, project as it was', async (n, project) => {
  const id = `learning_old_project_${n}`;
  seed({ id, sourceFile: `ψ/memory/learnings/old-${n}.md`, createdBy: 'oracle_learn', project, file: true });
  const got = await call('GET', `/api/learn/${id}`);
  expect(got.status, JSON.stringify(got.body)).toBe(200);
  expect(got.body.project).toBe(project);
  const res = await call('PUT', `/api/learn/${id}`, { concepts: [...got.body.concepts, 'sent-back'], project: got.body.project, origin: got.body.origin, sourceFile: got.body.sourceFile, tier: got.body.tier });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row(id)).toMatchObject({ project, concepts: '["seeded","sent-back"]' });
});

test('another value that may not be a project is still 400 and the row keeps its project', async () => {
  seed({ id: 'learning_old_project_kept', sourceFile: 'ψ/memory/learnings/old-kept.md', createdBy: 'oracle_learn', project: 'a//b', file: true });
  const res = await call('PUT', '/api/learn/learning_old_project_kept', { project: 'a//c' });
  expect(res.status).toBe(400);
  expect(res.body.error).toContain('Invalid project');
  expect(row('learning_old_project_kept')?.project).toBe('a//b');
});
