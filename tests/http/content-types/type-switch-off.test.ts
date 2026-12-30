import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { json, put, tierHarness } from '../tiers/_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => { h = await tierHarness('cthttp-off'); app = (await import('@/routes/content-types/routes.gen.ts')).default; });
afterAll(() => h.restore());

const one = async (key: string) => json(await app.handle(new Request(`http://local/api/content-types/${key}`)));

test('PUT {enabled:false} switches an owner type off, GET shows it, PUT {enabled:true} turns it back on', async () => {
  const made = await app.handle(put('http://local/api/content-types/organisation', { label: { en: 'Organisation', th: 'องค์กร' }, extends: 'memory', from: ['ψ/memory/organisations/**'], fields: { site: { kind: 'url' } } }));
  expect(made.status).toBe(200);
  expect((await one('organisation')).enabled).toBe(true);

  const off = await app.handle(put('http://local/api/content-types/organisation', { enabled: false }));
  expect(off.status).toBe(200);
  expect((await json(off)).type).toMatchObject({ key: 'organisation', enabled: false });
  expect((await one('organisation')).enabled).toBe(false);
  const file = JSON.parse(readFileSync(`${h.root}/content-types/organisation.json`, 'utf8'));
  expect(file).toMatchObject({ enabled: false, extends: 'memory', fields: { site: { kind: 'url' } } }); // the rest of the file is kept
  const list = await json(await app.handle(new Request('http://local/api/content-types')));
  expect(list.types.find((t: any) => t.key === 'organisation')).toMatchObject({ enabled: false }); // still listed

  const on = await app.handle(put('http://local/api/content-types/organisation', { enabled: true }));
  expect(on.status).toBe(200);
  expect((await one('organisation')).enabled).toBe(true);
});

test('a built-in type switches off through its own overlay file', async () => {
  const off = await app.handle(put('http://local/api/content-types/retro', { enabled: false }));
  expect(off.status).toBe(200);
  expect(await one('retro')).toMatchObject({ enabled: false, origin: 'override' });
  expect(JSON.parse(readFileSync(`${h.root}/content-types/retro.json`, 'utf8'))).toEqual({ key: 'retro', enabled: false });
});

test('a non-boolean enabled is a 400, and so is a switch on a type that does not exist', async () => {
  expect((await app.handle(put('http://local/api/content-types/retro', { enabled: 'no' }))).status).toBe(400);
  const ghost = await app.handle(put('http://local/api/content-types/ghost', { enabled: false }));
  expect(ghost.status).toBe(400);
  expect((await json(ghost)).errors).toEqual(['no content type "ghost"']);
});

test('saving the whole definition again (the Studio editor) keeps the switch where it was', async () => {
  await app.handle(put('http://local/api/content-types/meeting', { extends: 'memory', fields: {} }));
  await app.handle(put('http://local/api/content-types/meeting', { enabled: false }));
  await app.handle(put('http://local/api/content-types/meeting', { extends: 'memory', fields: { agenda: { kind: 'text' } } }));
  expect(await one('meeting')).toMatchObject({ enabled: false });
});
