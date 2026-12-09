/** GET/POST /api/menu/layout, and `layout` on POST /api/menu/nav: where the Studio draws its menu, sidebar or header. */
import { beforeEach, expect, test } from 'bun:test';
import { createRoutes } from '@/routes/menu/routes.gen.ts';
import { setSetting } from '@/db/index.ts';
import { LAYOUT_SETTING } from '@/menu/chrome-layout.ts';
import { NAV_SETTING } from '@/menu/nav-store.ts';
import { requestJson } from './_helpers.ts';

const app = createRoutes();
beforeEach(() => { setSetting(LAYOUT_SETTING, null); setSetting(NAV_SETTING, null); });

test('nothing set: sidebar, source default, no time', async () => {
  const read = await requestJson(app, 'GET', '/api/menu/layout');
  expect(read.json).toEqual({ layout: 'sidebar', source: 'default', updatedAt: null });
});

test('header is saved and served, with the time it was set', async () => {
  const saved = await requestJson(app, 'POST', '/api/menu/layout', { layout: 'header' });
  expect(saved.status).toBe(200);
  expect(saved.json.layout).toBe('header');
  expect(saved.json.source).toBe('set');
  expect(typeof saved.json.updatedAt).toBe('number');
  expect((await requestJson(app, 'GET', '/api/menu/layout')).json.layout).toBe('header');
});

test('a layout that is not sidebar or header is refused and the saved one stays', async () => {
  await requestJson(app, 'POST', '/api/menu/layout', { layout: 'header' });
  const bad = await requestJson(app, 'POST', '/api/menu/layout', { layout: 'left' });
  expect(bad.status).toBe(400);
  expect(bad.json.error).toContain('sidebar, header');
  expect((await requestJson(app, 'GET', '/api/menu/layout')).json.layout).toBe('header');
});

test('reset clears the choice', async () => {
  await requestJson(app, 'POST', '/api/menu/layout', { layout: 'header' });
  const reset = await requestJson(app, 'POST', '/api/menu/layout', { reset: true });
  expect(reset.json).toEqual({ layout: 'sidebar', source: 'default', updatedAt: null });
});

test('POST /api/menu/nav { layout } alone moves the menu and leaves it as it was', async () => {
  const moved = await requestJson(app, 'POST', '/api/menu/nav', { layout: 'header' });
  expect(moved.status).toBe(200);
  expect(moved.json.source).toBe('default');
  expect(moved.json.chrome.layout).toBe('header');
  expect((await requestJson(app, 'GET', '/api/menu/nav')).json.chrome.layout).toBe('header');
});

test('a bad layout with a menu saves neither', async () => {
  const before = await requestJson(app, 'GET', '/api/menu/nav');
  const bad = await requestJson(app, 'POST', '/api/menu/nav', { layout: 'top', sections: before.json.sections.slice(0, 1) });
  expect(bad.status).toBe(400);
  const after = await requestJson(app, 'GET', '/api/menu/nav');
  expect(after.json.source).toBe('default');
  expect(after.json.chrome.source).toBe('default');
});

test('a bad menu with a good layout saves neither', async () => {
  const bad = await requestJson(app, 'POST', '/api/menu/nav', { layout: 'header', sections: [{ key: 'Bad Key', label: 'X', tabs: [{ label: 'X', path: '/x' }] }] });
  expect(bad.status).toBe(400);
  expect((await requestJson(app, 'GET', '/api/menu/layout')).json.source).toBe('default');
});
