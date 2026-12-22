// PUT /api/learn/:id that sends back the row's own `sourceFile`, unchanged, with another change: the row is not being
// pointed anywhere, so the request is accepted whatever path the row's own writer gave it.
import { expect, test } from 'bun:test';
import { OUTSIDE, routesOf, row, seed } from '@tests/_support/note-writers-kit.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const call = routesOf(learnRoutes);
for (const doc of OUTSIDE) seed(doc);

test.each(OUTSIDE.map((doc) => [doc.sourceFile, doc] as const))('the note at %s, sent back with its own sourceFile, is accepted', async (_, doc) => {
  const res = await call('PUT', `/api/learn/${doc.id}`, { sourceFile: doc.sourceFile, concepts: ['kept-in-place'] });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row(doc.id)).toMatchObject({ source_file: doc.sourceFile, concepts: '["kept-in-place"]' });
});

test('a note under ψ/memory, sent back with its own sourceFile, is accepted', async () => {
  const made = await call('POST', '/api/learn', { pattern: 'A note on the default path.' });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const res = await call('PUT', `/api/learn/${made.body.id}`, { sourceFile: made.body.file, concepts: ['kept-in-place'] });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row(made.body.id)).toMatchObject({ source_file: made.body.file });
});
