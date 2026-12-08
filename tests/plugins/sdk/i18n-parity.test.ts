/**
 * The Studio's `t` (frontend/shared-ui/src/i18n/translate.ts) and the server's copy (src/plugins/sdk/i18n-translate.ts) are two
 * files because src/ cannot import from frontend/ (Docker and the npm package carry only src/). One table of cases goes through
 * both, so a rule changed in one place and not the other fails here (#3161).
 */
import { describe, expect, test } from 'bun:test';
import * as browser from '../../../frontend/shared-ui/src/i18n/translate.ts';
import * as server from '@/plugins/sdk/i18n-translate.ts';

const catalogs = {
  en: { 'k.hello': 'Hello {name}', 'k.only': 'Only en', 'k.n_one': '{count} item', 'k.n_other': '{count} items', 'k.big': '{n:number} files', 'k.at': 'at {when:datetime}', 'k.d': '{when:date}', 'k.t': '{when:time}' },
  th: { 'k.hello': 'สวัสดี {name}', 'k.n_other': '{count} รายการ', 'k.big': '{n:number} ไฟล์' },
  ar: { 'k.n_zero': 'لا شيء', 'k.n_one': 'واحد', 'k.n_two': 'اثنان', 'k.n_few': '{count} قليل', 'k.n_many': '{count} كثير', 'k.n_other': '{count} آخر' },
};
const at = Date.UTC(2026, 11, 8, 3, 4, 5);

const cases: Array<[locale: string, keys: string | string[], vars?: Record<string, string | number | Date>]> = [
  ['en', 'k.hello', { name: 'Nat' }], ['th', 'k.hello', { name: 'นัท' }], ['th', 'k.only'], ['fr', 'k.hello', { name: 'x' }], ['th', 'k.missing'],
  ['en', 'k.hello'], ['en', ['p.k.hello', 'k.hello'], { name: 'a' }], ['th', ['p.nope', 'k.nope']],
  ['en', 'k.n', { count: 0 }], ['en', 'k.n', { count: 1 }], ['en', 'k.n', { count: 2 }], ['th', 'k.n', { count: 1 }], ['th', 'k.n', { count: 7 }],
  ...[0, 1, 2, 3, 11, 100].map((count): [string, string, Record<string, number>] => ['ar', 'k.n', { count }]),
  ['en', 'k.big', { n: 1234567.891 }], ['th', 'k.big', { n: 1234567.891 }],
  ['en', 'k.at', { when: at }], ['th', 'k.at', { when: new Date(at) }], ['en', 'k.d', { when: new Date(at).toISOString() }], ['th', 'k.t', { when: at }], ['en', 'k.d', { when: 'junk' }],
];

describe('one table, two engines', () => {
  for (const [locale, keys, vars] of cases) {
    test(`${locale} ${JSON.stringify(keys)} ${JSON.stringify(vars ?? {})}`, () => {
      expect(server.translate(catalogs, locale, keys, vars)).toBe(browser.translate(catalogs, locale, keys, vars));
    });
  }

  test('the helpers agree', () => {
    for (const tag of ['th', 'TH-th', 'en_US', 'fr', '', null, undefined, '<x>', 'toolongtag']) expect(server.baseLocale(tag)).toBe(browser.baseLocale(tag));
    expect(server.flatten({ a: { b: 'x' }, c: 1 })).toEqual(browser.flatten({ a: { b: 'x' }, c: 1 }));
    expect(server.formatNumber(1234.5, 'th')).toBe(browser.formatNumber(1234.5, 'th'));
    expect(server.formatDate(at, 'th')).toBe(browser.formatDate(at, 'th'));
    expect(server.SOURCE_LOCALE).toBe(browser.SOURCE_LOCALE);
  });

  test('the table is not vacuous: it really exercises plurals, formats and fallback', () => {
    expect(browser.translate(catalogs, 'en', 'k.n', { count: 2 })).toBe('2 items');
    expect(browser.translate(catalogs, 'ar', 'k.n', { count: 3 })).toBe('3 قليل');
    expect(browser.translate(catalogs, 'th', 'k.only')).toBe('Only en');
    expect(browser.translate(catalogs, 'en', 'k.big', { n: 1234567.891 })).toBe('1,234,567.891 files');
  });
});
