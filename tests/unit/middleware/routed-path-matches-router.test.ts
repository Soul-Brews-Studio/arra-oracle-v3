// routerPath() must name the path Elysia really matches (#3388): the routed-path layer compares it with new URL().pathname.
// If an Elysia upgrade changes how the router finds the path, this file fails before the layer goes blind.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { routedPathAgrees, routerPath } from '@/middleware/routed-path.ts';

const URLS = [
  'http://local/api/search?q=a',
  'http://127.0.0.1:47778/api/v1/settings/',
  'http://[::1]:47778/api/health',
  'http://box.tail1234.ts.net/',
  'https://oracle.example.com/api/a%2Fb/c?x=/y',
  'http://box:47778/api/health',
  'http://ab/x/api/search?q=a',
  'http://a/xxx/api/health',
  'http://abc/x/y/z',
];
// A raw '#' in the request line stays in request.url, and the router does not end the path there.
const HASH_URLS = ['http://local/api/plugins/x#/toggle', 'http://local/a?b#c', 'http://local/a#b?c', 'http://local/#'];

test('routerPath is the path Elysia matches, for long and short hosts', async () => {
  const app = new Elysia().all('/*', ({ path }) => path);
  for (const url of URLS) expect([url, await (await app.handle(new Request(url))).text()]).toEqual([url, routerPath(url) ?? '']);
});

test('the two readings agree on an ordinary URL and differ on a host of 3 characters or fewer with no port', () => {
  for (const url of URLS.slice(0, 6)) expect([url, routedPathAgrees(url)]).toEqual([url, true]);
  for (const url of URLS.slice(6)) expect([url, routedPathAgrees(url)]).toEqual([url, false]);
  expect(routedPathAgrees('http://ab/')).toBe(false);
  expect(routedPathAgrees('http://abcd/api/health')).toBe(true);
});

test("routerPath ends the path where Elysia does: at '?' only, never at '#'", async () => {
  const app = new Elysia().all('/*', ({ path }) => path);
  for (const url of HASH_URLS) expect([url, await (await app.handle(new Request(url))).text()]).toEqual([url, routerPath(url) ?? '']);
  expect(HASH_URLS.map(routerPath)).toEqual(['/api/plugins/x#/toggle', '/a', '/a#b', '/#']);
});

test("a '#' before any '?' makes the two readings differ; after the '?' it is part of the query", () => {
  expect(HASH_URLS.map(routedPathAgrees)).toEqual([false, true, false, false]);
  expect(routedPathAgrees('http://local/api/plugins/x%23/toggle')).toBe(true);
});

test('a URL that does not parse, or holds a user or password, does not agree', () => {
  expect(routedPathAgrees('not a url')).toBe(false);
  expect(routedPathAgrees('http://localhost@evil.example/api/health')).toBe(false);
  expect(routedPathAgrees('http://user:pw@localhost:47778/api/health')).toBe(false);
});
