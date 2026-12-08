/** `host.t` and friends on the page-module host (#3161, SDK 0.2.6): the plugin's own catalog first, then core's, live on a language change. */
import { afterEach, expect, test } from 'bun:test';
import { clearNamespace, registerCatalog, setLocale } from '@ui-oracle/shared-ui';
import { createHost } from '../host';

const host = (plugin = 'greeter') => createHost(plugin, { setTitle: () => {}, controls: null });
afterEach(() => { setLocale('en'); clearNamespace('greeter'); clearNamespace('other'); });

test('t reads <plugin>.<key>, then core\'s <key>, in the active language, then en, then the key', () => {
  registerCatalog('en', { title: 'Greeter', hello: 'Hello {name}' }, 'greeter');
  registerCatalog('th', { title: 'ผู้ทักทาย' }, 'greeter');
  registerCatalog('en', { 'common.test-core': 'Core text' });
  const h = host();
  expect(h.t('title')).toBe('Greeter');
  expect(h.t('common.test-core')).toBe('Core text');
  setLocale('th');
  expect(h.t('title')).toBe('ผู้ทักทาย');
  expect(h.t('hello', { name: 'Nat' })).toBe('Hello Nat');   // th lacks it: en
  expect(h.t('nowhere')).toBe('nowhere');
});

test('one plugin never reads another plugin\'s keys', () => {
  registerCatalog('en', { title: 'Other title' }, 'other');
  expect(host('greeter').t('title')).toBe('title');
  expect(host('other').t('title')).toBe('Other title');
});

test('locale(), number() and date() follow the language', () => {
  const h = host();
  expect(h.locale()).toBe('en');
  expect(h.number(1234.5)).toBe('1,234.5');
  setLocale('th');
  expect(h.locale()).toBe('th');
  expect(h.date(Date.UTC(2026, 11, 8, 12))).toContain('2569');
});

test('onLocale runs on a language change or a new catalog, and stops after the unsubscribe', () => {
  const seen: string[] = [];
  const off = host().onLocale((locale) => seen.push(locale));
  setLocale('th');
  registerCatalog('th', { late: 'มาทีหลัง' }, 'greeter');
  off();
  setLocale('en');
  expect(seen).toEqual(['th', 'th']);
});
