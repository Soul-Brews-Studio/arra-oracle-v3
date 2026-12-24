// A space whose id is the base64url of another space's id ("YWJj" = "abc") must not read or wipe that space's gist url through
// the legacy read-through: its old-style key `tenant:YWJj:menu_gist_url` is abc's NEW row (#3388).
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-menu-b64-'));
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = path.join(tmp, 'oracle.db');
delete process.env.ORACLE_MENU_GIST_URL; delete process.env.ORACLE_MENU_GIST;
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { getMenuSource, _resetMenuSource } = await import('@/menu/config.ts');
const { clearMenuGistUrl, applyMenuGistUrl } = await import('@/menu/source-store.ts');
afterAll(() => { dbMod.closeDb(); dbMod.resetDefaultDatabaseForTests(':memory:'); fs.rmSync(tmp, { recursive: true, force: true }); });

test("YWJj neither reads abc's url nor wipes it", async () => {
  expect(Buffer.from('abc').toString('base64url')).toBe('YWJj');
  await runWithTenant('abc', () => applyMenuGistUrl('https://gist.github.com/x/secret-abc'));
  _resetMenuSource();
  expect(runWithTenant('YWJj', () => getMenuSource().url)).toBeNull();
  runWithTenant('YWJj', () => clearMenuGistUrl());
  _resetMenuSource();
  expect(runWithTenant('abc', () => getMenuSource().url)).toBe('https://gist.github.com/x/secret-abc');
});
