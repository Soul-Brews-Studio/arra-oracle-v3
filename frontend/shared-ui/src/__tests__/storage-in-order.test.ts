/** Names without a server are put in order once: they are the home server's, unless anything in the storage speaks of another one. */
import { expect, test } from 'bun:test';
import { B, Browser, HOME, HOME_GETS, LIST, plain } from './browser-tabs';
import { later, openWhile } from './open-while';

const list = (...hosts: string[]) => ({ [LIST]: JSON.stringify(hosts) });

test('home all the time: token, tenant and space stay, with no question and no notice', () => {
  for (const address of [undefined, 'localhost:47778', `${HOME}/`, 'app.buildwithoracle.com:47778']) {
    const browser = new Browser(plain('home', address));
    for (let i = 0; i < 2; i += 1) {
      const tab = browser.open();
      tab.ask();
      expect([address, tab.studio.askedHost(), tab.studio.removedValues(), tab.studio.storageRefused(), browser.carried()]).toEqual([address, null, [], false, HOME_GETS]);
      browser.sent = [];
    }
    expect([...browser.store.keys()].filter((k) => !k.includes('@'))).toEqual(['arra-server-keys']);
  }
});

test('the names of the home server are no sign of another one, in the list or as the address', () => {
  for (const extra of [list('localhost:47778', `${HOME}/`, 'app.buildwithoracle.com'), list(), { 'oracle-studio-host': '' }]) {
    const browser = new Browser({ ...plain('home'), ...extra });
    const tab = browser.open();
    tab.ask();
    expect([extra, tab.studio.removedValues(), browser.carried()]).toEqual([extra, [], HOME_GETS]);
  }
});

test('any sign of another server: the values are removed and named, nothing is sent; only a stored address is asked about', () => {
  const signs: Array<[Record<string, string>, string | null]> = [
    [{ 'oracle-studio-host': B }, B],
    [{ 'oracle-studio-host': 'b%2Eworkers.dev' }, null],
    [{ 'oracle-studio-host': 'http://b\u3002workers.dev' }, null],
    [list(HOME, B), null],
    [list('127.0.0.1:47778'), null],
    [{ [LIST]: '{}' }, null],
    [{ 'arra-server-ask': B }, B],
    [{ 'arra-server-removed': 'arra-tenant' }, null],
    [{ 'arra-server-keys': 'closing' }, null],
  ];
  for (const [extra, asks] of signs) {
    const browser = new Browser({ ...plain('b'), ...extra });
    const tab = browser.open();
    tab.ask();
    later(browser);
    expect([extra, tab.studio.askedHost(), tab.studio.removedValues().length, browser.carried()]).toEqual([extra, asks, 3, []]);
  }
});

test('a load that could not finish leaves a sign: the address may go before the next one', () => {
  for (const op of ['setItem', 'removeItem'] as const) for (const key of ['arra-tenant-token', 'arra-server-keys', 'arra-server-ask', 'oracle-studio-host']) {
    const browser = new Browser(plain('b', B));
    browser.fault = (_, o, k) => (o === op && k === key ? 'throw' : undefined);
    const tab = browser.open();
    tab.studio.noticeSeen();
    tab.studio.answerHost(false);
    browser.fault = () => undefined;
    browser.store.delete('oracle-studio-host');
    later(browser);
    expect([op, key, browser.carried()]).toEqual([op, key, []]);
  }
});

test('two tabs of this Studio start at the same time: home keeps its values, values of B go nowhere', () => {
  for (const [before, want] of [[plain('home'), HOME_GETS], [plain('b', B), []]] as const) {
    let n = 1;
    for (; ; n += 1) {
      const browser = new Browser(before);
      const all = openWhile(browser, [[n, () => browser.open().ask()]]);
      later(browser);
      expect([n, browser.carried()]).toEqual([n, [...want]]);
      if (!all) break;
    }
    expect(n).toBeGreaterThan(20);
  }
});

test('a storage with hardly any room: home keeps its values, in the room of the cache', () => {
  for (const free of [0, 10, 25, 60, 100, 200]) {
    const browser = new Browser({ ...plain('home'), 'oracle_cache/v1:search': 'x'.repeat(500), 'arra:theme': 'light' });
    browser.room = [...browser.store].reduce((sum, [k, v]) => sum + k.length + v.length, 0) + free;
    const tab = browser.open();
    tab.ask();
    expect([free, tab.studio.storageRefused(), browser.carried(), browser.store.get('arra:theme')]).toEqual([free, false, HOME_GETS, 'light']);
  }
});

test('the storage is cleared while a page is open: a name without a server that comes afterwards is not taken for home\'s', () => {
  const browser = new Browser();
  browser.open();
  browser.clear();
  browser.store.set('arra-tenant-token', 'b-late');
  browser.open().ask();
  expect(browser.carried()).toEqual([]);
});

test('a yes that was written but could not be read back is taken back, at once or with Stay; the server before it stays', () => {
  for (const before of [{}, { 'arra-server': 'http://c.example:47778' }]) {
    const browser = new Browser(before);
    const tab = browser.open('now', `${HOME}/?host=${B}`);
    let written = false;
    browser.fault = (_, op, key) => {
      if (key !== 'arra-server') return;
      if (op === 'setItem' && !written) { written = true; return; }
      return written ? 'throw' : undefined;
    };
    expect(tab.studio.answerHost(true)).toBe(false);
    browser.fault = () => undefined;
    tab.studio.answerHost(false);
    expect([before, browser.store.get('arra-server')]).toEqual([before, (before as Record<string, string>)['arra-server']]);
  }
});
