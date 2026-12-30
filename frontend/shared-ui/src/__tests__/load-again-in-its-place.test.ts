/**
 * "Load it again" keeps a tab in its space, and is no choice. Two notices for two spaces are both open when a token is saved: each tab loads
 * the page by itself then, and what one of them wrote for all would bring the other up in the wrong space.
 */
import { expect, test } from 'bun:test';
import { B, Browser, HOME, type Tab } from './browser-tabs';

const stands = ({ studio }: Tab) => [studio.activeOrigin, studio.getTenant(), studio.getSpace()];
const go = ({ studio }: Tab, tenant: string, space = 'all') => { studio.setTenant(tenant); studio.setSpace(space); };

test('two tabs in two spaces load again, in any order: each comes up in its own, and nothing is chosen by it', () => {
  const browser = new Browser(), maple = browser.open(), cedar = browser.open();
  go(maple, 'maple', 'self');
  go(cedar, 'cedar');
  const kept = new Map(browser.store);
  for (const { studio } of [cedar, maple]) studio.loadAgain();
  expect([stands(cedar.again()), stands(maple.again())]).toEqual([[HOME, 'cedar', 'all'], [HOME, 'maple', 'self']]);
  expect([cedar.reloads, maple.reloads, browser.store]).toEqual([1, 1, kept]);
  expect(stands(browser.open())).toEqual([HOME, 'cedar', 'all']); // a new tab begins where the person went last
});

test('it counts for one load: the browser\'s own reload takes the last choice of any tab', () => {
  const browser = new Browser(), first = browser.open(), second = browser.open();
  go(first, 'cedar');
  first.studio.loadAgain();
  go(second, '');
  const again = first.again();
  expect([stands(again), stands(again.again())]).toEqual([[HOME, 'cedar', 'all'], [HOME, '', 'all']]);
});

test('another server was chosen meanwhile: the tab follows, into the space that is kept for that one', () => {
  const browser = new Browser(), first = browser.open(), second = browser.open();
  go(first, 'cedar');
  second.studio.setStoredHost(B);
  go(second.again(), 'birch');
  first.studio.loadAgain();
  expect(stands(first.again())).toEqual([B, 'birch', 'all']);
});

test('a browser that refuses the storage of one tab: Studio is drawn, where the person went last', () => {
  const browser = new Browser();
  browser.tabStoreBlocked = true;
  const tab = browser.open();
  go(tab, 'cedar');
  tab.studio.loadAgain();
  expect([tab.reloads, stands(tab.again())]).toEqual([1, [HOME, 'cedar', 'all']]);
});

test('the storage could not be put in order at one load: the next one looks at what is kept, a pick and an older choice', () => {
  for (const [kept, press, comesUp] of [['', 'cedar', 'cedar'], ['maple', null, 'maple']] as const) {
    const browser = new Browser(kept ? { 'arra-server-keys': 'done', [`arra-tenant@${HOME}`]: kept } : {});
    browser.fault = () => 'throw';
    const tab = browser.open();
    browser.fault = () => undefined;
    expect([stands(tab), tab.studio.storageRefused()]).toEqual([[HOME, '', 'all'], true]);
    if (press) go(tab, press);
    tab.studio.loadAgain();
    expect(stands(tab.again())).toEqual([HOME, comesUp, 'all']);
  }
});
