/** The rules of `t()` (#3161): fallback chain, variables, plurals, Intl formats, language choice. */
import { describe, expect, test } from 'bun:test';
import { baseLocale, flatten, formatDate, formatNumber, interpolate, pickLocale, translate, type Catalog } from '../translate';

const en: Catalog = {
  'a.hello': 'Hello {name}',
  'a.only-en': 'Only English',
  'a.files_one': '{count} file',
  'a.files_other': '{count} files',
  'a.plain': 'plain',
};
const th: Catalog = {
  'a.hello': 'สวัสดี {name}',
  'a.files_other': '{count} ไฟล์',
};
const catalogs = { en, th };

describe('translate: fallback chain', () => {
  test('the active language wins', () => expect(translate(catalogs, 'th', 'a.hello', { name: 'นัท' })).toBe('สวัสดี นัท'));
  test('a key th lacks falls back to en', () => expect(translate(catalogs, 'th', 'a.only-en')).toBe('Only English'));
  test('a key nobody has is the key itself, never blank', () => expect(translate(catalogs, 'th', 'a.nope')).toBe('a.nope'));
  test('a language with no catalog at all reads en', () => expect(translate(catalogs, 'fr', 'a.hello', { name: 'x' })).toBe('Hello x'));
  test('a list of keys: the first one the language has, per language, then the last key', () => {
    expect(translate(catalogs, 'th', ['p.title', 'a.hello'], { name: 'a' })).toBe('สวัสดี a');
    expect(translate({ en: { 'p.title': 'Plugin title' }, th }, 'th', ['p.title', 'a.hello'], { name: 'a' })).toBe('สวัสดี a');
    expect(translate(catalogs, 'en', ['p.title', 'a.nope'])).toBe('a.nope');
  });
});

describe('translate: variables', () => {
  test('{name} is replaced, a number as written', () => expect(interpolate('{a} and {b}', { a: 'x', b: 2 }, 'en')).toBe('x and 2'));
  test('a variable nobody gave stays visible', () => expect(interpolate('Hi {who}', {}, 'en')).toBe('Hi {who}'));
  test('{n:number} formats through Intl in the active language', () => {
    expect(interpolate('{n:number}', { n: 1234567.5 }, 'en')).toBe(formatNumber(1234567.5, 'en'));
    expect(interpolate('{n:number}', { n: 1234567.5 }, 'en')).toBe('1,234,567.5');
  });
  test('{when:date|time|datetime} format a Date, a timestamp or an ISO string; junk stays as given', () => {
    const at = Date.UTC(2026, 11, 8, 3, 4, 5);
    expect(interpolate('{when:date}', { when: new Date(at) }, 'en')).toBe(formatDate(at, 'en'));
    expect(interpolate('{when:time}', { when: at }, 'en')).toBe(formatDate(at, 'en', { timeStyle: 'short' }));
    expect(interpolate('{when:datetime}', { when: new Date(at).toISOString() }, 'th')).toBe(formatDate(at, 'th', { dateStyle: 'medium', timeStyle: 'short' }));
    expect(interpolate('{when:date}', { when: 'not a date' }, 'en')).toBe('not a date');
  });
  test('the same date reads differently in Thai (Buddhist year)', () => {
    expect(formatDate(Date.UTC(2026, 11, 8, 12), 'th')).not.toBe(formatDate(Date.UTC(2026, 11, 8, 12), 'en'));
    expect(formatDate(Date.UTC(2026, 11, 8, 12), 'th')).toContain('2569');
  });
});

describe('translate: plurals follow Intl.PluralRules of the language read', () => {
  test('en: one and other', () => {
    expect(translate(catalogs, 'en', 'a.files', { count: 1 })).toBe('1 file');
    expect(translate(catalogs, 'en', 'a.files', { count: 2 })).toBe('2 files');
    expect(translate(catalogs, 'en', 'a.files', { count: 0 })).toBe('0 files');
  });
  test('th has one category, so `_other` serves every count', () => {
    expect(translate(catalogs, 'th', 'a.files', { count: 1 })).toBe('1 ไฟล์');
    expect(translate(catalogs, 'th', 'a.files', { count: 5 })).toBe('5 ไฟล์');
  });
  test('without a `count` the plain key is read, and a key with no plural forms still works with one', () => {
    expect(translate(catalogs, 'en', 'a.plain', { count: 3 })).toBe('plain');
    expect(translate(catalogs, 'en', 'a.hello', { count: 3, name: 'z' })).toBe('Hello z');
  });
  test('a category the catalog has no form for falls to `_other` (ru has few and many; the catalog wrote only one and other)', () => {
    const ru = { en, ru: { 'a.files_one': '{count} файл', 'a.files_other': '{count} файлов' } };
    expect(translate(ru, 'ru', 'a.files', { count: 1 })).toBe('1 файл');
    expect(translate(ru, 'ru', 'a.files', { count: 3 })).toBe('3 файлов');
  });
  test('a string count is not a plural', () => expect(translate(catalogs, 'en', 'a.files', { count: '1' })).toBe('a.files'));
});

describe('language choice', () => {
  test('a saved choice first, then the browser languages in order, else en', () => {
    expect(pickLocale(['th', 'en-US'], ['en', 'th'])).toBe('th');
    expect(pickLocale([null, 'th-TH', 'en'], ['en', 'th'])).toBe('th');
    expect(pickLocale(['fr-FR', 'th_TH'], ['en', 'th'])).toBe('th');
    expect(pickLocale(['fr-FR', 'de'], ['en', 'th'])).toBe('en');
    expect(pickLocale([], ['en', 'th'])).toBe('en');
  });
  test('a saved language this build does not ship is skipped, not trusted', () => expect(pickLocale(['xx', 'th'], ['en', 'th'])).toBe('th'));
  test('baseLocale reads tags and refuses junk', () => {
    expect(baseLocale('TH-th')).toBe('th');
    expect(baseLocale('en_US')).toBe('en');
    expect(baseLocale('<script>')).toBe('');
    expect(baseLocale(undefined)).toBe('');
  });
});

test('flatten: nested catalogs become dotted keys, non-strings are dropped', () => {
  expect(flatten({ a: { b: 'x', c: { d: 'y' } }, e: 'z', n: 3, list: ['q'] })).toEqual({ 'a.b': 'x', 'a.c.d': 'y', e: 'z' });
});
