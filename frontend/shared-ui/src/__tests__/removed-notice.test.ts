/** What Studio no longer keeps in this browser is named, until the person has seen it. */
import { expect, test } from 'bun:test';
import { B, Browser, C, HOME, plain } from './browser-tabs';

test('the notice names what was really there: the space alone, the tenant alone, all of them, or nothing', () => {
  const all = plain('b');
  for (const [values, names] of [[['arra-space'], ['arra-space']], [['arra-tenant'], ['arra-tenant']], [Object.keys(all), Object.keys(all)], [[], []]]) {
    const browser = new Browser({ 'oracle-studio-host': B, ...Object.fromEntries(values!.map((k) => [k, all[k]!])) });
    expect(browser.open().studio.removedValues()).toEqual(names!);
  }
});

test('it stays through a reload, shows with a question about another address too, and goes when it was seen', () => {
  const browser = new Browser(plain('b', B));
  browser.open();
  const { studio } = browser.open('now', `${HOME}/?host=${C}`);
  expect([studio.askedHost(), studio.removedValues().length]).toEqual([C, 3]);
  studio.noticeSeen();
  expect([studio.removedValues(), browser.open().studio.removedValues()]).toEqual([[], []]);
});

test('the address is asked about until it has an answer, also after a reload', () => {
  const browser = new Browser(plain('b', B));
  browser.open();
  const { studio } = browser.open();
  expect(studio.askedHost()).toBe(B);
  studio.answerHost(false);
  expect(browser.open().studio.askedHost()).toBeNull();
});

test('an address nobody can read: no question, and the notice shows', () => {
  const { studio } = new Browser(plain('b', 'https://a:b@b.example')).open();
  expect([studio.askedHost(), studio.activeOrigin, studio.removedValues().length]).toEqual([null, HOME, 3]);
});

test('no copy of a removed value is kept anywhere', () => {
  const browser = new Browser(plain('b', B));
  browser.open();
  expect([...browser.store.values()].filter((v) => /b-(token|tenant|space)/.test(v))).toEqual([]);
});
