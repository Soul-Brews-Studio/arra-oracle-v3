// A plugin that is switched off answers nothing from that moment on, whichever way it was switched, and answers again when
// it is switched on, without a restart.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { savePluginChoice } from '@/catalog/state.ts';
import { handlePluginSwitch } from '@/tools/plugin-switch.ts';
import { handlePluginSet } from '@/tools/plugins.ts';
import { NAME, ROUTES, answer, offKit, type OffKit } from './kit.ts';

let kit: OffKit;
beforeEach(async () => { kit = await offKit(); });
afterEach(() => kit.close());

const manifestEnabled = (enabled: boolean) => {
  const path = join(kit.dir, 'plugin.json');
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), enabled }));
};

const WAYS: Record<string, (enabled: boolean) => Promise<unknown> | unknown> = {
  'oracle_plugin_set (MCP, inside the server)': (enabled) => handlePluginSet({ name: NAME, enabled }),
  'oracle_plugin_switch (MCP, inside the server)': (enabled) => handlePluginSwitch({ names: [NAME], enabled }),
  'POST /api/plugins/catalog/:name': (enabled) => kit.set(`/api/plugins/catalog/${NAME}`, { enabled }),
  'POST /api/plugins/catalog-switch': (enabled) => kit.set('/api/plugins/catalog-switch', { names: [NAME], enabled }),
  'POST /api/plugins/:name/toggle': (enabled) => kit.set(`/api/plugins/${NAME}/toggle`, { enabled }),
  'PATCH /api/plugins/:name/state': (enabled) => kit.set(`/api/plugins/${NAME}/state`, { enabled }, 'PATCH'),
  'plugin.json edited': manifestEnabled,
  'the saved row, as another process on the same database writes it': (enabled) => savePluginChoice(NAME, { enabled }),
};

for (const [way, turn] of Object.entries(WAYS)) {
  test(`${way}: off is off at once, on is on again`, async () => {
    expect((await kit.ask('GET', '/api/zz-switch/get')).status).toBe(200);
    expect(kit.ran()).toBe(1);
    await turn(false);
    const got = await answer(kit, 'GET', '/api/zz-switch/get');
    expect(got).toEqual(await answer(kit, 'GET', '/api/zz-nobody/get'));
    expect([got.status, kit.ran()]).toEqual([404, 1]);
    await turn(true);
    expect((await kit.ask('GET', '/api/zz-switch/get')).status).toBe(200);
    expect(kit.ran()).toBe(2);
  });
}

test('every route of it answers what a path nobody serves answers, and none of its code runs', async () => {
  for (const [method, path] of ROUTES) expect([method, path, (await kit.ask(method, path)).status]).not.toEqual([method, path, 404]);
  const before = kit.ran();
  expect(before).toBeGreaterThan(5);
  await handlePluginSet({ name: NAME, enabled: false });
  for (const [method, path] of [...ROUTES, ['PATCH', '/api/zz-switch/get']]) {
    expect([method, path, await answer(kit, method, path)]).toEqual([method, path, await answer(kit, method, '/zz-nobody/x')]);
  }
  for (const path of ['/api/v1/zz-switch/get', '/api/v1/zz-switch/any/a']) expect([path, (await kit.askServer('GET', path)).status]).toEqual([path, 404]);
  expect(kit.ran()).toBe(before);
});

test('its folder moved away: it is gone at once', async () => {
  mkdirSync(join(kit.root, '.removed'));
  renameSync(kit.dir, join(kit.root, '.removed', NAME));
  expect((await kit.ask('GET', '/api/zz-switch/get')).status).toBe(404);
});
