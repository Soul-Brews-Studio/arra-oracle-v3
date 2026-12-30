// Studio's New note and Edit panels: the bodies its own form helpers build (frontend/src/pages/learn/learnModel.ts)
// are accepted by POST /api/learn and PUT /api/learn/:id. The forms carry a title, a body, concepts and a tier, never
// a `sourceFile`; a note whose file is not under the root's ψ/memory can be opened and saved like any other. A new note's
// file is there with the text typed, and the row holds what the form sent.
import { expect, test } from 'bun:test';
import { OUTSIDE, exists, read, routesOf, row, seed, textOf } from '@tests/_support/note-writers-kit.ts';
import { formFromEntry, learnPayload, notePayload } from '../../../frontend/src/pages/learn/learnModel.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const call = routesOf(learnRoutes);
for (const doc of OUTSIDE) seed(doc);
const form = { title: 'A note from the Studio', content: 'Typed into the New note panel.', concepts: 'studio, audit' };

test('the forms send no sourceFile', () => {
  expect(Object.keys(notePayload(form, 'principle')).sort()).toEqual(['concepts', 'pattern', 'source', 'tier']);
  expect(Object.keys(learnPayload(form)).sort()).toEqual(['concepts', 'pattern', 'source']);
});

test('a new note from the panel is stored under ψ/memory/learnings', async () => {
  const res = await call('POST', '/api/learn', notePayload(form, 'principle'));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toMatch(/^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/);
  expect(row(res.body.id)).toMatchObject({ type: 'learning', source_file: res.body.file, tier: 'principle', concepts: '["studio","audit"]', project: null, created_by: 'oracle_learn', tenant_id: 'default' });
  expect(read(res.body.file)).toContain('A note from the Studio');
  expect(read(res.body.file)).toContain('Typed into the New note panel.');
  expect(textOf(res.body.id)).toContain('Typed into the New note panel.');
});

test('a new note with no tier named is stored too', async () => {
  const res = await call('POST', '/api/learn', learnPayload({ ...form, title: 'A second note from the Studio' }));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.file).toStartWith('ψ/memory/learnings/');
  expect(row(res.body.id)).toMatchObject({ type: 'learning', source_file: res.body.file, concepts: '["studio","audit"]', created_by: 'oracle_learn' });
  expect(read(res.body.file)).toContain('A second note from the Studio');
});

test('a note made in the panel is opened and saved again', async () => {
  const made = await call('POST', '/api/learn', notePayload({ ...form, title: 'A note to edit' }, 'principle'));
  const entry = (await call('GET', `/api/learn/${made.body.id}`)).body;
  const res = await call('PUT', `/api/learn/${made.body.id}`, notePayload({ ...formFromEntry(entry), content: 'Edited in the panel.' }, 'principle'));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(textOf(made.body.id)).toContain('Edited in the panel.');
  expect(row(made.body.id)).toMatchObject({ source_file: made.body.file, tier: 'principle', created_by: 'oracle_learn', tenant_id: 'default' });
  expect(exists(made.body.file)).toBe(true);
});

test.each(OUTSIDE.map((doc) => [doc.sourceFile, doc] as const))('the note at %s is opened in the Edit panel and saved', async (_, doc) => {
  const opened = await call('GET', `/api/learn/${doc.id}`);
  expect(opened.status, JSON.stringify(opened.body)).toBe(200);
  const edited = { ...formFromEntry(opened.body), content: 'Saved from the Edit panel.', concepts: 'studio' };
  const res = await call('PUT', `/api/learn/${doc.id}`, notePayload(edited, 'principle'));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(row(doc.id)).toMatchObject({ source_file: doc.sourceFile, tier: 'principle', concepts: '["studio"]', created_by: doc.createdBy });
  expect(row(doc.id)?.tenant_id).toBe('default');
  expect(textOf(doc.id)).toContain('Saved from the Edit panel.');
});
