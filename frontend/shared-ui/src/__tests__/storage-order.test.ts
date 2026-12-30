/** The order of the steps that put the storage in order, with another tab at work between two of them. */
import { expect, test } from 'bun:test';
import { B, Browser, C, HOME, HOME_GETS, LIST, plain } from './browser-tabs';
import { later, openWhile } from './open-while';

const STATE = 'arra-server-keys';
const ADDRESS = 'oracle-studio-host';
const put = (browser: Browser, values: Record<string, string>) => { for (const [k, v] of Object.entries(values)) browser.store.set(k, v); };
const ofB = (browser: Browser) => browser.carried().filter((v) => /^(?:hub:)?b-/.test(v));

test('what was found is written down before the first value is removed', () => {
  const browser = new Browser(plain('b', B));
  let seen: unknown;
  browser.fault = (_, op, key) => {
    if (op === 'removeItem' && key in plain('b')) seen ??= [browser.store.get(STATE), browser.store.get('arra-server-ask')];
  };
  browser.open();
  expect(seen).toEqual(['closing', B]);
});

test('the state cannot be written: the address to ask about is, and a value that comes afterwards does not go home', () => {
  const browser = new Browser({ [ADDRESS]: B });
  browser.fault = (_, op, key) => (op === 'setItem' && key === STATE ? 'throw' : undefined);
  browser.open().ask();
  browser.fault = () => undefined;
  browser.store.set('arra-tenant-token', 'b-token');
  browser.store.delete(ADDRESS);
  later(browser);
  expect(browser.carried()).toEqual([]);
});

test('each mark is enough by itself, also after the person has answered', () => {
  const marks = { [STATE]: 'closing', 'arra-server-ask': B, 'arra-server-removed': 'arra-tenant-token' };
  for (const [mark, value] of Object.entries(marks)) {
    const browser = new Browser({ ...plain('b'), [mark]: value });
    browser.fault = (_, op, key) => (op === 'setItem' || (op === 'removeItem' && key in plain('b')) ? 'throw' : undefined);
    const tab = browser.open();
    tab.studio.answerHost(false);
    tab.studio.noticeSeen();
    browser.fault = () => undefined;
    later(browser);
    expect([mark, browser.carried()]).toEqual([mark, []]);
  }
});

test('the address goes away after it was read, or comes with its values at any time', () => {
  // The first four calls read the state and the address, twice each.
  for (let n = 5; ; n += 1) {
    const browser = new Browser(plain('b', B));
    const all = openWhile(browser, [[n, () => browser.store.delete(ADDRESS)]]);
    later(browser);
    expect([n, browser.carried()]).toEqual([n, []]);
    if (!all) break;
  }
  for (let n = 1; ; n += 1) {
    const browser = new Browser();
    const all = openWhile(browser, [[n, () => put(browser, plain('b', B))]]);
    later(browser);
    expect([n, ofB(browser)]).toEqual([n, []]);
    if (!all) break;
  }
});

test('another tab finishes between two reads: a value that comes afterwards is not taken for home\'s', () => {
  const browser = new Browser();
  openWhile(browser, [[3, () => put(browser, { [STATE]: 'done', ...plain('b') })]]);
  later(browser);
  expect(browser.carried()).toEqual([]);
});

test('a value that comes after home\'s were moved stays out, also when this load ends there', () => {
  const browser = new Browser({ 'arra-space': 'hub:home-space' });
  let once = false;
  browser.fault = (_, op, key) => {
    if (once || op !== 'removeItem' || key !== ADDRESS) return;
    once = true;
    browser.store.set('arra-tenant-token', 'b-token');
  };
  browser.open().ask();
  browser.fault = () => undefined;
  later(browser);
  expect([once, browser.carried()]).toEqual([true, [`hub:home-space -> ${HOME}`]]);
});

test('no cache to drop: room for one value more is enough to move all three', () => {
  const browser = new Browser(plain('home'));
  browser.room = [...browser.store].reduce((sum, [k, v]) => sum + k.length + v.length, 0) + 100;
  const tab = browser.open();
  tab.ask();
  expect([tab.studio.storageRefused(), browser.carried(), browser.store.has(LIST)]).toEqual([false, HOME_GETS, false]);
});

test('a choice that cannot be read is not written over', () => {
  const browser = new Browser({ 'arra-server': C });
  const tab = browser.open('now', `${HOME}/?host=${B}`);
  browser.fault = (_, op, key) => (op === 'getItem' && key === 'arra-server' ? 'throw' : undefined);
  expect(tab.studio.answerHost(true)).toBe(false);
  browser.fault = () => undefined;
  tab.studio.answerHost(false);
  expect(browser.store.get('arra-server')).toBe(C);
});
