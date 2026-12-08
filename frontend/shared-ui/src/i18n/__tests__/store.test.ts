/** The client store (#3161): catalogs, the active language, plugin namespaces, menu labels. */
import { afterEach, describe, expect, test } from 'bun:test';
import { clearNamespace, getLocale, hasKey, labelOf, registerCatalog, scoped, setLocale, subscribeI18n, t } from '../index';

afterEach(() => { setLocale('en'); clearNamespace('hub'); clearNamespace('other'); });

describe('the store', () => {
  test('t reads the active language and falls back to en then the key', () => {
    registerCatalog('en', { 'x.one': 'One', 'x.two': 'Two' });
    registerCatalog('th', { 'x.one': 'หนึ่ง' });
    expect(t('x.one')).toBe('One');
    setLocale('th');
    expect(getLocale()).toBe('th');
    expect(t('x.one')).toBe('หนึ่ง');
    expect(t('x.two')).toBe('Two');
    expect(t('x.three')).toBe('x.three');
  });

  test('setLocale tells subscribers; the same language again is silent', () => {
    let calls = 0;
    const off = subscribeI18n(() => { calls += 1; });
    setLocale('th');
    setLocale('th');
    expect(calls).toBe(1);
    off();
    setLocale('en');
    expect(calls).toBe(1);
  });

  test('a plugin catalog lives under its own name and `scoped` reads its own key before core\'s', () => {
    registerCatalog('en', { 'common.title': 'Core title' });
    registerCatalog('en', { title: 'Hub title', only: 'Hub only' }, 'hub');
    registerCatalog('en', { title: 'Other title' }, 'other');
    expect(t('hub.title')).toBe('Hub title');
    expect(scoped('hub')('title')).toBe('Hub title');
    expect(scoped('other')('title')).toBe('Other title');
    expect(scoped('hub')('common.title')).toBe('Core title');   // the plugin reuses core's strings
    expect(t('title')).toBe('title');                            // a plugin's key is never in core's space
  });

  test('a plugin cannot overwrite core: its keys are prefixed, so `common.ok` from a plugin is `<plugin>.common.ok`', () => {
    registerCatalog('en', { 'common.ok': 'OK' });
    registerCatalog('en', { 'common.ok': 'Hijacked' }, 'hub');
    expect(t('common.ok')).toBe('OK');
  });

  test('clearNamespace drops a plugin\'s keys and no one else\'s', () => {
    registerCatalog('en', { a: 'A' }, 'hub');
    registerCatalog('en', { a: 'B' }, 'other');
    clearNamespace('hub');
    expect(hasKey('en', 'hub.a')).toBe(false);
    expect(hasKey('en', 'other.a')).toBe(true);
  });

  test('a catalog for a junk language tag is ignored', () => {
    registerCatalog('<x>', { 'junk.key': 'x' });
    expect(t('junk.key')).toBe('junk.key');
  });
});

describe('labelOf: menu text is data', () => {
  test('a label with a catalog key is translated; one a user renamed stays as written', () => {
    registerCatalog('en', { 'menu.tab.compare-methods': 'Compare methods' });
    registerCatalog('th', { 'menu.tab.compare-methods': 'เทียบวิธีค้นหา' });
    setLocale('th');
    expect(labelOf('menu.tab', 'Compare methods')).toBe('เทียบวิธีค้นหา');
    expect(labelOf('menu.tab', 'My own tab')).toBe('My own tab');
    expect(labelOf('menu.tab', 'Graph 3D')).toBe('Graph 3D');
  });
});
