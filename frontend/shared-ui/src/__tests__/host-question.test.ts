/** Studio asks before it talks to another server: a link, or an address that is not confirmed, changes nothing until the person says yes. */
import { expect, test } from 'bun:test';
import { kept, openStudio, page, PAGE, reopen, stored } from './host-env';

const OTHER = 'https://oracle.example';

test('a link to another server changes nothing by itself, and leaves the address bar', async () => {
  const host = await openStudio(`${PAGE}/search?host=${encodeURIComponent(OTHER)}&q=tea#top`);
  expect(host.apiUrl('/api/health')).toBe(`${PAGE}/api/health`);
  expect(host.wsUrl('/api/ping/ws')).toBe('ws://localhost:47778/api/ping/ws');
  expect(host.isDefault).toBe(true);
  expect(host.askedHost()).toBe(OTHER);
  expect(kept()).toEqual([]);
  expect(page).toEqual({ href: `${PAGE}/search?q=tea#top`, reloads: 0 });
});

test('no: the address is forgotten and nothing is stored', async () => {
  const host = await openStudio(`${PAGE}/?host=${OTHER}`);
  host.answerHost(false);
  expect(host.askedHost()).toBeNull();
  expect(kept()).toEqual([]);
  expect(page.reloads).toBe(0);
});

test('yes: the next page load talks to it and does not ask again; a link still asks for a third one', async () => {
  (await openStudio(`${PAGE}/?host=${OTHER}`)).answerHost(true);
  expect(page.reloads).toBe(1);
  const next = await reopen(`${PAGE}/`);
  expect([next.apiUrl('/api/health'), next.askedHost(), next.isRemote]).toEqual([`${OTHER}/api/health`, null, true]);
  expect((await reopen(`${PAGE}/?host=${OTHER}`)).askedHost()).toBeNull();
  const third = await reopen(`${PAGE}/?host=third.example:1`);
  expect([third.activeOrigin, third.askedHost()]).toEqual([OTHER, 'http://third.example:1']);
  third.answerHost(false);
  expect((await reopen(`${PAGE}/`)).activeOrigin).toBe(OTHER);
});

test('an address that is not confirmed is not used: it is asked about, and no removes it', async () => {
  const host = await openStudio(`${PAGE}/`, { 'oracle-studio-host': 'oracle.example:47778' });
  expect(host.apiUrl('/api/health')).toBe(`${PAGE}/api/health`);
  expect(host.askedHost()).toBe('http://oracle.example:47778');
  host.answerHost(false);
  expect((await reopen(`${PAGE}/`)).askedHost()).toBeNull();
  expect(stored.has('oracle-studio-host')).toBe(false);
});

test('a link and a stored address that is not confirmed: each is asked about', async () => {
  const host = await openStudio(`${PAGE}/?host=${OTHER}`, { 'oracle-studio-host': 'https://old.example' });
  expect(host.askedHost()).toBe(OTHER);
  host.answerHost(false);
  expect(host.askedHost()).toBe('https://old.example');
});

test('recent hosts are suggestions: one of them is never used by itself', async () => {
  const host = await openStudio(`${PAGE}/`, { 'arra-server-recent': JSON.stringify([OTHER]) });
  expect([host.activeOrigin, host.askedHost(), host.getRecentHosts()]).toEqual([PAGE, null, [OTHER]]);
});

test('the hosted Studio: its default local server needs no question, another one does', async () => {
  const hosted = 'https://studio.buildwithoracle.com';
  const own = await openStudio(`${hosted}/?host=localhost:47778`, { 'oracle-studio-host': 'localhost:47778' });
  expect([own.activeOrigin, own.askedHost()]).toEqual(['http://localhost:47778', null]);
  const other = await openStudio(`${hosted}/?host=localhost:47901`);
  expect([other.activeOrigin, other.askedHost()]).toEqual(['http://localhost:47778', 'http://localhost:47901']);
});

test('what is not a plain http(s) server address is dropped without a question', async () => {
  for (const bad of ['javascript://x/%0aalert(1)', 'file:///etc', 'https://localhost:47778@oracle.example', '', ' ', 'https://', 'http://a b']) {
    const host = await openStudio(`${PAGE}/?host=${encodeURIComponent(bad)}`, { 'oracle-studio-host': bad });
    expect([bad, host.activeOrigin, host.askedHost(), host.wasLinkRefused()]).toEqual([bad, PAGE, null, bad.trim() !== '']);
  }
});

test('a public page of ours is no arra server: a link to one is refused, not asked about, and Change host does not keep it', async () => {
  for (const bad of ['https://god.buildwithoracle.com', 'my.workers.dev:47778']) {
    const host = await openStudio(`${PAGE}/?host=${bad}`);
    expect([bad, host.askedHost(), host.wasLinkRefused(), host.serverOrigin(bad)]).toEqual([bad, null, true, null]);
    host.setStoredHost(bad);
    expect(kept()).toEqual([]);
  }
  expect((await openStudio(`${PAGE}/?host=workers.dev.example:1`)).askedHost()).toBe('http://workers.dev.example:1');
});

test('script: the page\'s own server; the hosted Studio also takes it from this computer; a yes is not enough', async () => {
  (await openStudio(`${PAGE}/?host=${OTHER}`)).answerHost(true);
  const own = await reopen(`${PAGE}/`);
  expect(own.activeOrigin).toBe(OTHER);
  expect([PAGE, OTHER, 'http://localhost:47901', 'http://127.0.0.1:47778'].map(own.mayRunScriptFrom)).toEqual([true, false, false, false]);
  const hosted = await openStudio('https://studio.buildwithoracle.com/');
  expect(['http://localhost:47901', 'http://127.0.0.1:47778', OTHER, 'https://localhost.example'].map(hosted.mayRunScriptFrom)).toEqual([true, true, false, false]);
});

test('"stay" in one tab leaves a server alone that another tab confirmed meanwhile', async () => {
  const host = await openStudio(`${PAGE}/`, { 'oracle-studio-host': 'https://old.example' });
  stored.set('arra-server', OTHER);
  host.answerHost(false);
  expect(host.askedHost()).toBeNull();
  expect((await reopen(`${PAGE}/`)).activeOrigin).toBe(OTHER);
});
