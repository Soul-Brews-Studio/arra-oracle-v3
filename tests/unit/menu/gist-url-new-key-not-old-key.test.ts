// A space's menu settings key must never be the key an earlier build wrote for ANOTHER space (#3388). The id "amdh" is the
// base64url of "jga": without the `menu:` prefix jga's key was `tenant:amdh:menu_gist_url`, the row amdh saved long ago,
// so jga read amdh's gist url and cleared it.
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-menu-prefix-'));
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = path.join(tmp, 'oracle.db');
delete process.env.ORACLE_MENU_GIST_URL; delete process.env.ORACLE_MENU_GIST;
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { getMenuSource, _resetMenuSource } = await import('@/menu/config.ts');
const { clearMenuGistUrl, applyMenuGistUrl } = await import('@/menu/source-store.ts');
afterAll(() => { dbMod.closeDb(); dbMod.resetDefaultDatabaseForTests(':memory:'); fs.rmSync(tmp, { recursive: true, force: true }); });

const OLD_ROW = 'tenant:amdh:menu_gist_url';

test("jga neither reads nor clears the row amdh saved under the old key", () => {
  expect(Buffer.from('jga').toString('base64url')).toBe('amdh');
  dbMod.setSetting(OLD_ROW, 'https://gist.github.com/x/amdh-old');
  _resetMenuSource();
  expect(runWithTenant('jga', () => getMenuSource().url)).toBeNull();
  runWithTenant('jga', () => clearMenuGistUrl());
  expect(dbMod.getSetting(OLD_ROW)).toBe('https://gist.github.com/x/amdh-old');
});

test('jga saves and reads its own url, and the old row is still not touched', async () => {
  await runWithTenant('jga', () => applyMenuGistUrl('https://gist.github.com/x/jga-new'));
  expect(runWithTenant('jga', () => getMenuSource().url)).toBe('https://gist.github.com/x/jga-new');
  expect(dbMod.getSetting(OLD_ROW)).toBe('https://gist.github.com/x/amdh-old');
});
