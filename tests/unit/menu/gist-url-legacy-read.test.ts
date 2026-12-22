// A gist url saved under the old key (`tenant:<id>:menu_gist_url`) is still read, and once cleared it stays cleared (#3388).
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-menu-legacy-'));
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = path.join(tmp, 'oracle.db');
delete process.env.ORACLE_MENU_GIST_URL; delete process.env.ORACLE_MENU_GIST;
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { getMenuSource, _resetMenuSource } = await import('@/menu/config.ts');
const { clearMenuGistUrl, applyMenuGistUrl } = await import('@/menu/source-store.ts');
afterAll(() => { dbMod.closeDb(); dbMod.resetDefaultDatabaseForTests(':memory:'); fs.rmSync(tmp, { recursive: true, force: true }); });

test('the old row is read through, and clearing removes it too', () => {
  dbMod.setSetting('tenant:blue:menu_gist_url', 'https://gist.github.com/x/old');
  _resetMenuSource();
  expect(runWithTenant('blue', () => getMenuSource().url)).toBe('https://gist.github.com/x/old');
  expect(runWithTenant('cedar', () => getMenuSource().url)).toBeNull();
  runWithTenant('blue', () => clearMenuGistUrl());
  expect(runWithTenant('blue', () => getMenuSource().url)).toBeNull();
});

test('a new url is written under the injective key and the old row is emptied', async () => {
  dbMod.setSetting('tenant:blue:menu_gist_url', 'https://gist.github.com/x/old');
  await runWithTenant('blue', () => applyMenuGistUrl('https://gist.github.com/x/new'));
  expect(dbMod.getSetting('tenant:blue:menu_gist_url')).toBeNull();
  expect(dbMod.getSetting(`menu:tenant:${Buffer.from('blue').toString('base64url')}:menu_gist_url`)).toBe('https://gist.github.com/x/new');
  expect(runWithTenant('blue', () => getMenuSource().url)).toBe('https://gist.github.com/x/new');
});
