// #3388: a single-user server has no credential and no named space. The caller on this machine IS the admin there
// (src/server/store-admin.ts, open local mode), so a fresh install writes its default space, makes its first space the
// documented way (POST /api/tenants), and may also just write under a new id. A web page the owner has open is not it.
import { expect, test } from 'bun:test';
import { asSpace, mount } from '@tests/_support/space-create-kit.ts';

const server = await mount();

test('the default space writes with no header and as `default`', async () => {
  expect((await server.learn()).status).toBe(200);
  expect((await server.learn(asSpace('default'))).status).toBe(200);
});

test('a page from another site cannot create a space through the owner\'s browser', async () => {
  const res = await server.learn({ ...asSpace('page-co'), 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' });
  expect(res.status, res.text).toBe(403);
  expect(server.rows('page-co')).toEqual([0, 0]);
});

test('a caller that is not on this machine cannot create a space', async () => {
  const res = await server.learn({ ...asSpace('lan-co'), 'x-arra-peer-ip': '192.168.1.50', host: '192.168.1.10:47778' });
  expect(res.status, res.text).toBe(403);
  expect(server.rows('lan-co')).toEqual([0, 0]);
});

test('the first space the documented way: POST /api/tenants from this machine, then anyone writes into it', async () => {
  const made = await server.ask('POST', '/api/v1/tenants', {}, { id: 'first-co' });
  expect(made.status, made.text).toBe(200);
  const res = await server.learn({ ...asSpace('first-co'), 'x-arra-peer-ip': '192.168.1.50', host: '192.168.1.10:47778' });
  expect(res.status, res.text).toBe(200);
  expect(server.rows('first-co')).toEqual([1, 1]);
});

test('the local caller is the admin: its write under a new id makes the space', async () => {
  const res = await server.learn(asSpace('local-co'));
  expect(res.status, res.text).toBe(200);
  expect(server.rows('local-co')).toEqual([1, 1]);
});
