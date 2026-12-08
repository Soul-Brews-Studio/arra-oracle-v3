/** plugin.json `i18n` and `ctx.host.i18n` (#3161, SDK 0.2.6): validated in the manifest, gated by needs `i18n`, read from the plugin's own folder. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHost } from '@/plugins/sdk/host.ts';
import { i18nFilesOf, readPluginCatalog, validateI18nManifest } from '@/plugins/sdk/i18n-manifest.ts';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from '../_fixtures.ts';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const tmp = mkdtempSync(join(tmpdir(), 'arra-i18n-'));
const outside = mkdtempSync(join(tmpdir(), 'arra-i18n-out-'));
const files = { en: 'locales/en.json', th: 'locales/th.json', de: 'locales/de.json', fr: 'locales/escape.json' };

beforeAll(async () => {
  env = await openSdkTestDb();
  mkdirSync(join(tmp, 'locales'));
  writeFileSync(join(tmp, 'locales/en.json'), JSON.stringify({ title: 'Report', 'files_one': '{count} file', 'files_other': '{count} files', nested: { deep: 'Deep {x}' }, hello: 'Hello {name}' }));
  writeFileSync(join(tmp, 'locales/th.json'), JSON.stringify({ title: 'รายงาน', files_other: '{count} ไฟล์', hello: 'สวัสดี {name}' }));
  writeFileSync(join(tmp, 'locales/de.json'), '{ not json');
  writeFileSync(join(outside, 'secret.json'), JSON.stringify({ title: 'STOLEN' }));
  symlinkSync(join(outside, 'secret.json'), join(tmp, 'locales/escape.json'));
});
afterAll(() => { env.close(); rmSync(tmp, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }); });

const host = (needs: string[], i18n: Record<string, string> | undefined = files) => createHost({ name: 'report', version: '1.0.0', dir: tmp, config: {}, host: { needs }, i18n });
const setLocale = (value: string | null) => env.dbMod.sqlite.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('ui_locale', ?, 0) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(value);

describe('the manifest block', () => {
  const ok = { en: 'locales/en.json', th: 'locales/th.json' };
  test('a good block, or none, passes', () => { expect(() => validateI18nManifest(ok)).not.toThrow(); expect(() => validateI18nManifest(undefined)).not.toThrow(); });
  test.each([
    ['not an object', 'locales/en.json'], ['an array', ['en']], ['empty', {}],
    ['no en', { th: 'locales/th.json' }],
    ['a locale that is not 2-3 lower-case letters', { en: 'a.json', 'EN-us': 'b.json' }],
    ['a path that climbs out', { en: '../en.json' }], ['an absolute path', { en: '/etc/passwd.json' }],
    ['a dot folder', { en: '.hidden/en.json' }], ['not .json', { en: 'locales/en.txt' }], ['not a string', { en: 3 }],
  ] as Array<[string, unknown]>)('refused: %s', (_why, value) => { expect(() => validateI18nManifest(value)).toThrow(/i18n/); });

  test('normalizeUnifiedPluginManifest runs it: a bad block skips the plugin, a good one is kept as written', () => {
    const base = { name: 'x', version: '1.0.0', entry: './index.ts' };
    expect(() => normalizeUnifiedPluginManifest({ ...base, i18n: { en: '../x.json' } })).toThrow(/i18n.en/);
    expect(normalizeUnifiedPluginManifest({ ...base, i18n: ok }).i18n).toEqual(ok);
  });

  test('i18nFilesOf keeps only the usable entries', () => {
    expect(i18nFilesOf({ en: 'a.json', 'x y': 'b.json', th: '../c.json' })).toEqual({ en: 'a.json' });
    expect(i18nFilesOf(undefined)).toBeUndefined();
  });
});

describe('reading a catalog', () => {
  test('flat and nested files come out flat', () => {
    expect(readPluginCatalog(tmp, files, 'en')).toMatchObject({ title: 'Report', 'nested.deep': 'Deep {x}' });
  });
  test('a language with no file, bad JSON, or a symlink out of the folder is null', () => {
    expect(readPluginCatalog(tmp, files, 'ja')).toBeNull();
    expect(readPluginCatalog(tmp, files, 'de')).toBeNull();
    expect(readPluginCatalog(tmp, files, 'fr')).toBeNull();
    expect(readPluginCatalog(tmp, undefined, 'en')).toBeNull();
  });
});

describe('host.i18n', () => {
  test('there only when the manifest names `i18n`', () => {
    expect(host(['db']).i18n).toBeUndefined();
    expect(typeof host(['i18n']).i18n?.t).toBe('function');
    expect(host(['i18n']).sdk.has('i18n')).toBe(true);
  });

  test('English when the user chose nothing; the user\'s language when they did (Settings -> ui_locale)', () => {
    setLocale(null);
    expect(host(['i18n']).i18n!.t('title')).toBe('Report');
    expect(host(['i18n']).i18n!.locale()).toBe('en');
    setLocale('th');
    expect(host(['i18n']).i18n!.t('title')).toBe('รายงาน');
    expect(host(['i18n']).i18n!.locale()).toBe('th');
  });

  test('falls back to en, then to the key; variables and plurals work; a call may name its own language', () => {
    setLocale('th');
    const { t } = host(['i18n']).i18n!;
    expect(t('nested.deep', { x: 'y' })).toBe('Deep y');          // th has no `nested.deep`: en answers
    expect(t('nowhere.key')).toBe('nowhere.key');
    expect(t('files', { count: 1 })).toBe('1 ไฟล์');             // th has one plural form
    expect(t('files', { count: 1 }, 'en')).toBe('1 file');
    expect(t('files', { count: 3 }, 'en')).toBe('3 files');
    expect(t('hello', { name: 'Nat' }, 'th-TH')).toBe('สวัสดี Nat');
  });

  test('a broken catalog file never throws: the key comes back', () => {
    setLocale('de');
    expect(host(['i18n']).i18n!.t('title')).toBe('Report');   // de is unreadable: en
    expect(host(['i18n'], { en: 'locales/missing.json' }).i18n!.t('title')).toBe('title');
  });

  test('locales() lists what the plugin ships; a plugin with no i18n block has none', () => {
    expect(host(['i18n']).i18n!.locales()).toEqual(['de', 'en', 'fr', 'th']);
    expect(host(['i18n'], {}).i18n!.locales()).toEqual([]);
  });
});

describe('through the loader: a plugin\'s handler gets the catalogs of its own folder', () => {
  test('ctx.host.i18n.t in an MCP tool, in the language the user chose', async () => {
    const dir = join(tmp, 'plugins-here');
    const plugin = pluginDir(dir, 'speaker', {
      sdk: '^0.2.6', host: { needs: ['i18n'] }, i18n: { en: 'l/en.json', th: 'l/th.json' },
      mcpTools: [{ name: 'say', description: 'say hello', inputSchema: { type: 'object', properties: {} }, handler: 'say' }],
    }, 'export function say(ctx) { return { ok: true, body: { text: ctx.host.i18n.t("hi", { name: "Nat" }), locale: ctx.host.i18n.locale() } }; }\n');
    mkdirSync(join(plugin, 'l'));
    writeFileSync(join(plugin, 'l/en.json'), JSON.stringify({ hi: 'Hi {name}' }));
    writeFileSync(join(plugin, 'l/th.json'), JSON.stringify({ hi: 'สวัสดี {name}' }));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.pluginStatuses()).toEqual([{ name: 'speaker', status: 'ok' }]);
    setLocale(null);
    expect(await runtime.callMcpTool('say')).toEqual({ ok: true, body: { text: 'Hi Nat', locale: 'en' } });
    setLocale('th');
    expect(await runtime.callMcpTool('say')).toEqual({ ok: true, body: { text: 'สวัสดี Nat', locale: 'th' } });
  });

  test('a plugin with a bad i18n block is skipped with a warning, not loaded half-way', async () => {
    const dir = join(tmp, 'plugins-bad');
    pluginDir(dir, 'badi18n', { i18n: { th: 'l/th.json' } });
    const warnings: string[] = [];
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: (m) => warnings.push(m) });
    expect(runtime.pluginStatuses()).toEqual([]);
    expect(warnings.join('\n')).toContain('i18n needs "en"');
  });
});
