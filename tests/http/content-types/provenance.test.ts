import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from '../tiers/_harness.ts';
import { DECISION_NOTE } from '@tests/unit/content-types/_kit.ts';
import { indexNote } from '@tests/unit/content-types/_index.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => { h = await tierHarness('cthttp-prov'); app = (await import('@/routes/content-types/routes.gen.ts')).default; });
afterAll(() => h.restore());

test('GET /api/documents/:id/provenance returns the provenance columns, the type and the own field values', async () => {
  const [id] = await indexNote(h, 'p.md', DECISION_NOTE);
  const res = await app.handle(new Request(`http://local/api/documents/${id}/provenance`));
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(Object.keys(body)).toEqual(['id', 'type', 'type_known', 'provenance', 'fields', 'own_fields']);
  expect(body).toMatchObject({ id, type: 'decision', type_known: true, own_fields: ['decided_by', 'status', 'replaces'] });
  expect(body.provenance).toEqual({
    source_kind: 'file', source_ref: 'ψ/memory/learnings/p.md', project: null, room: 'general', machine: body.provenance.machine,
    said_by: 'nat', posted_by: 'boy', ingested_by: 'indexer', said_at: '2026-12-01T00:00:00.000Z', ingested_at: body.provenance.ingested_at, valid_from: null,
  });
  expect(typeof body.provenance.machine).toBe('string');
  expect(body.provenance.ingested_at).toMatch(/^\d{4}-\d\d-\d\dT/);
  expect(body.fields).toEqual({ decided_by: ['nat', 'boy'], replaces: ['decision_old'], status: ['accepted'] });
});

test('number, date and boolean own fields come back typed', async () => {
  const { ownerType } = await import('@tests/unit/content-types/_kit.ts');
  ownerType(h.root, 'review', { key: 'review', extends: 'memory', fields: { score: { kind: 'number' }, due: { kind: 'date' }, done: { kind: 'boolean' } } });
  (await import('@/content-types/registry.ts')).loadRegistry({ fresh: true }); // the indexer rechecks the folder once a second
  const [id] = await indexNote(h, 'q.md', '---\ntype: review\nscore: 4.5\ndue: 2026-12-25\ndone: yes\n---\nbody');
  const body = await json(await app.handle(new Request(`http://local/api/documents/${id}/provenance`)));
  expect(body.fields).toEqual({ score: [4.5], due: [Date.parse('2026-12-25')], done: [true] });
});

test('an unknown document is a 404', async () => {
  const res = await app.handle(new Request('http://local/api/documents/nope/provenance'));
  expect(res.status).toBe(404);
  expect(await json(res)).toEqual({ error: 'no document "nope"' });
});
