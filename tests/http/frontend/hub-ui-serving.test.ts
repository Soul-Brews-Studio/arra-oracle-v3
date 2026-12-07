/** The arra hub UI (#3110) is a Studio route: /hub gets the one Studio shell, and a stray hub.html is never used. */
import { beforeAll, describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSpaMiddleware } from '../../../src/middleware/spa.ts';

let app: Elysia;
let distDir: string;
const html = (path: string) => app.handle(new Request(`http://local${path}`, { headers: { accept: 'text/html' } }));

beforeAll(() => {
  distDir = mkdtempSync(join(tmpdir(), 'hub-ui-dist-'));
  writeFileSync(join(distDir, 'index.html'), '<title>Arra</title>');
  writeFileSync(join(distDir, 'hub.html'), '<title>old separate hub app</title>');
  mkdirSync(join(distDir, 'plugins'));
  mkdirSync(join(distDir, 'media'));
  writeFileSync(join(distDir, 'media', 'demo.js'), 'export {}');
  app = new Elysia().use(createSpaMiddleware({ distDir })).get('/api/arra/status', () => ({ ok: true }));
});

describe('hub UI shell', () => {
  test('/hub and /hub/* serve the Studio shell, not a separate hub.html', async () => {
    for (const path of ['/hub', '/hub/', '/hub/nodes']) {
      const body = await (await html(path)).text();
      expect(body).toContain('<title>Arra</title>');
      expect(body).not.toContain('old separate hub app');
    }
  });
  test('other pages keep the same shell', async () => {
    expect(await (await html('/settings')).text()).toContain('<title>Arra</title>');
  });
  test('a folder in the build is a page route, not a crash (EISDIR)', async () => {
    const res = await html('/plugins');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<title>Arra</title>');
    expect(await (await html('/media')).text()).toContain('<title>Arra</title>');
    expect(await (await html('/media/demo.js')).text()).toBe('export {}');
  });
  test('the API is never shadowed', async () => {
    expect(await (await html('/api/arra/status')).json()).toEqual({ ok: true });
  });
});

test('a module the build ships under /plugins/ is served (Map 3D loads /plugins/map3d.mjs)', async () => {
  writeFileSync(join(distDir, 'plugins', 'map3d.mjs'), 'export default 1;');
  const res = await app.handle(new Request('http://localhost/plugins/map3d.mjs'));
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('javascript');
  expect(await res.text()).toBe('export default 1;');
});

test('a /plugins/ path with no file in the build still falls through to the routes', async () => {
  const res = await app.handle(new Request('http://localhost/plugins/nope.mjs'));
  expect(res.headers.get('content-type') ?? '').not.toContain('javascript');
});

test('a browser opening /plugins/<name> gets the app shell; a JSON client and a missing file do not', async () => {
  const page = await html('/plugins/map3d');
  expect(page.status).toBe(200);
  expect(page.headers.get('content-type')).toContain('text/html');
  const json = await app.handle(new Request('http://localhost/plugins/map3d'));
  expect(json.headers.get('content-type') ?? '').not.toContain('text/html');
});
