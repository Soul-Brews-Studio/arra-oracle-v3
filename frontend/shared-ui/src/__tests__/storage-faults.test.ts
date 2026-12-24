/** A storage that fails: Studio starts, and no server gets a value the person did not give it. */
import { expect, test } from 'bun:test';
import { B, Browser, HOME, HOME_GETS, plain, type Fault } from './browser-tabs';

const CASES = { 'values of B': plain('b', B), 'an address nobody can read': plain('b', 'https://a:b@b.example'), home: plain('home'), 'home, stored as an address': plain('home', 'localhost:47778') };
const ANSWERS = [undefined, false, true] as const;

/** One page load with requests and an answer. */
function visit(browser: Browser, answer?: boolean): void {
  const tab = browser.open();
  tab.ask();
  if (answer !== undefined) tab.studio.answerHost(answer);
  tab.ask();
}
function check(browser: Browser, name: string, at: unknown): void {
  const wrong = browser.carried().filter((c) => !HOME_GETS.includes(c));
  expect([name, at, wrong]).toEqual([name, at, []]);
}

test('each single call in turn, and every call from there on, throws or does nothing', () => {
  for (const [name, before] of Object.entries(CASES)) for (const how of ['throw', 'skip'] as const) for (const onwards of [false, true]) for (const answer of ANSWERS) {
    let n = 1;
    for (; ; n += 1) {
      const browser = new Browser(before);
      let hit = false;
      browser.fault = (i) => { if (onwards ? i < n : i !== n) return; hit = true; return how; };
      visit(browser, answer);
      visit(browser);
      check(browser, name, [how, onwards, answer, n]);
      browser.fault = () => undefined;
      browser.sent = [];
      for (let i = 0; i < 2; i += 1) visit(browser);
      check(browser, name, ['afterwards', how, onwards, answer, n]);
      if (name.startsWith('home')) expect([how, onwards, answer, n, browser.carried()]).toEqual([how, onwards, answer, n, HOME_GETS]);
      if (!hit) break;
    }
    expect(n).toBeGreaterThan(20);
  }
});

test('one kind of change is refused for one name, or for all, over several page loads', () => {
  const keys = ['arra-tenant-token', 'arra-tenant', 'arra-space', 'oracle-studio-host', 'arra-server-keys', undefined];
  for (const [name, before] of Object.entries(CASES)) for (const op of ['setItem', 'removeItem', 'getItem'] as const) for (const key of keys) for (const how of op === 'getItem' ? ['throw'] as const : ['throw', 'skip'] as const) for (const answer of ANSWERS) {
    const browser = new Browser(before);
    const refuse: Fault = (_, o, k) => (o === op && (key === undefined || k === key) ? how : undefined);
    browser.fault = refuse;
    visit(browser, answer);
    for (let i = 0; i < 2; i += 1) visit(browser);
    browser.fault = () => undefined;
    for (let i = 0; i < 2; i += 1) visit(browser);
    check(browser, name, [op, key, how, answer]);
  }
});

test('while a name without a server cannot be removed, nothing is sent and Studio says so; the next load that can goes on', () => {
  const browser = new Browser(plain('home'));
  browser.fault = (_, op) => (op === 'removeItem' ? 'throw' : undefined);
  const tab = browser.open();
  tab.ask();
  expect([tab.studio.storageRefused(), browser.carried(), browser.store.get('arra-server-keys')]).toEqual([true, [], undefined]);
  browser.fault = () => undefined;
  const next = browser.open();
  next.ask();
  expect([next.studio.storageRefused(), browser.carried()]).toEqual([false, HOME_GETS]);
});

test('a yes this browser cannot keep changes nothing: no reload, and home keeps its values', () => {
  const browser = new Browser(plain('home'));
  browser.open();
  const tab = browser.open('now', `http://localhost:47778/?host=${B}`);
  browser.fault = (_, op) => (op === 'setItem' ? 'throw' : undefined);
  expect([tab.studio.answerHost(true), tab.reloads, tab.studio.askedHost()]).toEqual([false, 0, B]);
  browser.fault = () => undefined;
  const next = browser.open();
  next.ask();
  expect([next.studio.isDefault, browser.carried()]).toEqual([true, HOME_GETS]);
});

test('a yes is kept when only the list of recent servers is refused', () => {
  const browser = new Browser();
  const tab = browser.open('now', `http://localhost:47778/?host=${B}`);
  browser.fault = (_, op, key) => (op === 'setItem' && key.endsWith('-recent') ? 'throw' : undefined);
  expect([tab.studio.answerHost(true), tab.reloads, browser.open().studio.activeOrigin]).toEqual([true, 1, B]);
});

test('a value that home already has under its own name stays; a plain one never goes over it, one that is missing is filled', () => {
  for (const address of [undefined, 'localhost:47778']) {
    const browser = new Browser({ ...plain('older', address), [`arra-tenant-token@${HOME}`]: 'home-token', [`arra-tenant@${HOME}`]: 'home-tenant' });
    for (let i = 0; i < 2; i += 1) browser.open().ask();
    expect(browser.carried()).toEqual([`home-tenant -> ${HOME}`, `home-token -> ${HOME}`, `hub:older-space -> ${HOME}`]);
  }
});
