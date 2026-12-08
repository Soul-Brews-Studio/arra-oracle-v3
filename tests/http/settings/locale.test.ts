/** The Studio's language is a setting (#3161): POST /api/settings { locale } saves it per tenant, GET /api/settings reads it back; '' or null clears it. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = mkdtempSync(join(tmpdir(), 'settings-locale-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { getScopedSetting, setScopedSetting } = await import('@/db/scoped-settings.ts');
const { default: update } = await import('@/routes/settings/update.ts');
const { default: read } = await import('@/routes/settings/get.ts');
const { activeLocale } = await import('@/plugins/sdk/i18n.ts');

const post = (body: Record<string, unknown>) => update.handle(new Request('http://local/api/settings/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const get = async () => (await read.handle(new Request('http://local/api/settings/'))).json() as Promise<Record<string, unknown>>;

beforeEach(() => setScopedSetting('ui_locale', null));
afterAll(() => {
  dbMod.closeDb();
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.dir], ['ORACLE_DB_PATH', saved.db]] as const) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  rmSync(root, { recursive: true, force: true });
});

test('nothing chosen: the settings answer says null and the server speaks en', async () => {
  expect((await get()).locale).toBeNull();
  expect(activeLocale()).toBe('en');
});

test('POST { locale: "th" } is saved, answered, read back, and is what the server speaks', async () => {
  const res = await post({ locale: 'th' });
  expect(res.status).toBe(200);
  expect((await res.json() as { locale: string }).locale).toBe('th');
  expect(getScopedSetting('ui_locale')).toBe('th');
  expect((await get()).locale).toBe('th');
  expect(activeLocale()).toBe('th');
});

test('a tag is lower-cased; "" and null go back to the browser\'s language', async () => {
  await post({ locale: ' TH ' });
  expect(getScopedSetting('ui_locale')).toBe('th');
  await post({ locale: '' });
  expect(getScopedSetting('ui_locale')).toBeNull();
  await post({ locale: 'en' });
  await post({ locale: null });
  expect((await get()).locale).toBeNull();
});

test('junk is refused and keeps what was saved', async () => {
  await post({ locale: 'th' });
  for (const locale of ['<script>', 'en-US', 'x', 'toolonglocale', '1234']) expect((await post({ locale })).status).toBeGreaterThanOrEqual(400);
  expect((await post({ locale: 5 })).status).toBe(422);
  expect(getScopedSetting('ui_locale')).toBe('th');
});

test('a request without `locale` leaves it alone (changing the password does not reset the language)', async () => {
  await post({ locale: 'th' });
  await post({ localBypass: true });
  expect(getScopedSetting('ui_locale')).toBe('th');
});
