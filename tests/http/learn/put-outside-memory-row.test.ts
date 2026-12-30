// PUT /api/learn/:id on a stored note whose file is not under the root's ψ/memory: a note under ψ/outbox, a note in a
// project folder (<host>/<owner>/<repo>/ψ/memory/...), a plugin's document. A change of content, concepts or project
// that sends no `sourceFile` is accepted, and the row keeps the path its own writer gave it.
import { expect, test } from 'bun:test';
import { OUTSIDE, routesOf, row, seed, textOf } from '@tests/_support/note-writers-kit.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const call = routesOf(learnRoutes);
for (const doc of OUTSIDE) seed(doc);

for (const doc of OUTSIDE) {
  test(`new content for the note at ${doc.sourceFile} is accepted`, async () => {
    const res = await call('PUT', `/api/learn/${doc.id}`, { pattern: 'A rewritten body about zebras.' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ id: doc.id, sourceFile: doc.sourceFile });
    expect(textOf(doc.id)).toContain('zebras');
  });

  test(`new concepts for the note at ${doc.sourceFile} are accepted`, async () => {
    const res = await call('PUT', `/api/learn/${doc.id}`, { concepts: ['audit', 'writers'] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.concepts).toEqual(['audit', 'writers']);
    expect(row(doc.id)).toMatchObject({ source_file: doc.sourceFile, concepts: '["audit","writers"]' });
  });

  test(`a new project for the note at ${doc.sourceFile} is accepted`, async () => {
    const res = await call('PUT', `/api/learn/${doc.id}`, { project: 'github.com/Acme/Gears' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(row(doc.id)).toMatchObject({ source_file: doc.sourceFile, project: 'github.com/acme/gears', created_by: doc.createdBy });
  });
}
