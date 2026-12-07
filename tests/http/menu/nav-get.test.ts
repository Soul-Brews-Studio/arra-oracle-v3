/** GET /api/menu/nav: with nothing saved, the default Studio header menu, marked as the default, plus an outline. */
import { beforeEach, expect, test } from 'bun:test';
import { createRoutes } from '../../../src/routes/menu/routes.gen.ts';
import { setSetting } from '../../../src/db/index.ts';
import { DEFAULT_NAV } from '../../../src/menu/studio-nav.ts';
import { NAV_SETTING } from '../../../src/menu/nav-store.ts';
import { requestJson } from './_helpers.ts';

const app = createRoutes();
beforeEach(() => setSetting(NAV_SETTING, null));

test('nothing saved: the default menu, the one the header draws', async () => {
  const { status, json } = await requestJson(app, 'GET', '/api/menu/nav');
  expect(status).toBe(200);
  expect(json.source).toBe('default');
  expect(json.updatedAt).toBeNull();
  expect(json.warning).toBeUndefined();
  expect(json.sections).toEqual(DEFAULT_NAV);
});

// Ask sits under Search in the header (2026-12-07: the old Menu editor listed it on its own, which the header never did).
test('the outline names each section with its tabs, Ask under Search', async () => {
  const { json } = await requestJson(app, 'GET', '/api/menu/nav');
  const lines = json.outline.split('\n');
  expect(lines).toHaveLength(DEFAULT_NAV.length);
  expect(lines[1]).toBe('2. Search [search]: Search /search · Ask /ask · Vector /vector · Compare methods /playground · Compare models /compare');
});
