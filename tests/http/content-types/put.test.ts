import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { json, put, tierHarness } from '../tiers/_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => { h = await tierHarness('cthttp-put'); app = (await import('@/routes/content-types/routes.gen.ts')).default; });
afterAll(() => h.restore());

const file = (key: string) => `${h.root}/content-types/${key}.json`;

test('PUT /api/content-types/:key writes the owner file and answers with the resolved type', async () => {
  const res = await app.handle(put('http://local/api/content-types/meeting', { label: { en: 'Meeting', th: 'ประชุม' }, extends: 'memory', fields: { agenda: { kind: 'text', index: ['fts'] } } }));
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(Object.keys(body)).toEqual(['saved', 'file', 'type']);
  expect(body).toMatchObject({ saved: true, file: file('meeting'), type: { key: 'meeting', origin: 'owner', node_count: 0 } });
  expect(body.type.fields.at(-1)).toMatchObject({ name: 'agenda', kind: 'text', index: ['fts'], inherited: false });
  expect(JSON.parse(readFileSync(file('meeting'), 'utf8'))).toMatchObject({ key: 'meeting', extends: 'memory' });
  const list = await json(await app.handle(new Request('http://local/api/content-types')));
  expect(list.types.map((t: any) => t.key)).toContain('meeting');
});

test('a built-in takes added own fields through an override file; redefining one is a 400 and writes nothing', async () => {
  const ok = await app.handle(put('http://local/api/content-types/decision', { fields: { cost: { kind: 'number' } } }));
  expect(ok.status).toBe(200);
  expect((await json(ok)).type).toMatchObject({ origin: 'override' });
  const bad = await app.handle(put('http://local/api/content-types/retro', { fields: { title: { kind: 'text' } } }));
  expect(bad.status).toBe(400);
  expect(await json(bad)).toEqual({ error: 'invalid content type', errors: ['fields.title: retro is built in; an override can only add fields, and title already exists'] });
  expect(existsSync(file('retro'))).toBe(false);
});

test('invalid definitions are a 400 with errors and nothing is written', async () => {
  const cases: Array<[string, unknown, string]> = [
    ['Bad_Key', {}, 'key: matches ^[a-z0-9-]+$'],
    ['t1', { extends: 'ghost' }, 'extends "ghost", which is not a known type'],
    ['t2', { fields: { a: { kind: 'wat' } } }, 'fields.a.kind: must be one of text, number, date, boolean, url, ref, term, json'],
    ['t3', { fields: { a: { kind: 'ref', to: 'ghost' } } }, 'fields.a.to: "ghost" is not a known type (or person, node)'],
    ['t4', { extends: 'memory', fields: { said_by: { kind: 'text' } } }, 'fields.said_by: already defined by a type this one extends'],
  ];
  for (const [key, body, message] of cases) {
    const res = await app.handle(put(`http://local/api/content-types/${key}`, body));
    expect(res.status).toBe(400);
    expect((await json(res)).errors).toContain(message);
    expect(existsSync(file(key))).toBe(false);
  }
});

test('the key in the URL wins over a different key in the body; a change that would break a dependent type is refused', async () => {
  await app.handle(put('http://local/api/content-types/base', { fields: { a: { kind: 'text' } } }));
  await app.handle(put('http://local/api/content-types/child', { extends: 'base' }));
  const res = await app.handle(put('http://local/api/content-types/base', { key: 'other', extends: 'child' }));
  expect(res.status).toBe(400);
  expect(JSON.parse(readFileSync(file('base'), 'utf8')).extends).toBeUndefined();
});
