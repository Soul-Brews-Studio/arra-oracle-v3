/** POST /api/menu/nav: saves a whole menu after checking it, refuses a bad one without saving, resets to the default. */
import { beforeEach, expect, test } from 'bun:test';
import { createRoutes } from '../../../src/routes/menu/routes.gen.ts';
import { setSetting } from '../../../src/db/index.ts';
import { DEFAULT_NAV } from '../../../src/menu/studio-nav.ts';
import { NAV_SETTING } from '../../../src/menu/nav-store.ts';
import { requestJson } from './_helpers.ts';

const app = createRoutes();
beforeEach(() => setSetting(NAV_SETTING, null));

// Ask moved out of Search into its own section, third in the bar.
const withoutAsk = DEFAULT_NAV.map((s) => (s.key === 'search' ? { ...s, tabs: s.tabs.filter((tab) => tab.path !== '/ask') } : s));
const custom = [withoutAsk[0], withoutAsk[1], { key: 'ask', label: '  Ask  ', tabs: [{ label: 'Ask', path: '/ask' }] }, ...withoutAsk.slice(2)];

test('a valid menu is saved, trimmed, and served from then on', async () => {
  const saved = await requestJson(app, 'POST', '/api/menu/nav', { sections: custom });
  expect(saved.status).toBe(200);
  expect(saved.json.source).toBe('custom');
  expect(saved.json.sections[2]).toEqual({ key: 'ask', label: 'Ask', tabs: [{ label: 'Ask', path: '/ask' }] });
  expect(saved.json.outline.split('\n')[2]).toBe('3. Ask [ask]: Ask /ask');
  const read = await requestJson(app, 'GET', '/api/menu/nav');
  expect(read.json.source).toBe('custom');
  expect(read.json.sections).toEqual(saved.json.sections);
  expect(typeof read.json.updatedAt).toBe('number');
});

test('a menu that breaks a rule is refused, and the saved one stays', async () => {
  await requestJson(app, 'POST', '/api/menu/nav', { sections: custom });
  const dup = await requestJson(app, 'POST', '/api/menu/nav', { sections: [...custom, { key: 'ask', label: 'Again', tabs: [{ label: 'X', path: '/x' }] }] });
  expect(dup.status).toBe(400);
  expect(dup.json.error).toContain('"ask" is used twice');
  const offsite = await requestJson(app, 'POST', '/api/menu/nav', { sections: [{ key: 'x', label: 'X', tabs: [{ label: 'Out', path: '//evil.example' }] }] });
  expect(offsite.status).toBe(400);
  expect(offsite.json.error).toContain('sections[0].tabs[0].path');
  const read = await requestJson(app, 'GET', '/api/menu/nav');
  expect(read.json.sections).toHaveLength(custom.length);
});

test('reset goes back to the default; neither sections nor reset is a 400', async () => {
  await requestJson(app, 'POST', '/api/menu/nav', { sections: custom });
  const reset = await requestJson(app, 'POST', '/api/menu/nav', { reset: true });
  expect(reset.json.source).toBe('default');
  expect(reset.json.sections).toEqual(DEFAULT_NAV);
  expect((await requestJson(app, 'POST', '/api/menu/nav', {})).status).toBe(400);
});

test('a saved menu that no longer passes is not used: the default is served, with the reason', async () => {
  setSetting(NAV_SETTING, '{not json');
  const broken = await requestJson(app, 'GET', '/api/menu/nav');
  expect(broken.json.source).toBe('default');
  expect(broken.json.warning).toContain('not valid JSON');
  setSetting(NAV_SETTING, JSON.stringify([{ key: 'Bad Key', label: 'X', tabs: [{ label: 'X', path: '/x' }] }]));
  const invalid = await requestJson(app, 'GET', '/api/menu/nav');
  expect(invalid.json.sections).toEqual(DEFAULT_NAV);
  expect(invalid.json.warning).toContain('sections[0].key');
});
