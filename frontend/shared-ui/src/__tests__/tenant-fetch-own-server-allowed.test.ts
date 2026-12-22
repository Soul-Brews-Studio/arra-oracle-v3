/**
 * #3388: deciding by where the request really goes must not lose the requests that do go to the arra server. Its own
 * /api, on the page's origin or on the API host, still carries the space name and token, in every way a page writes it.
 */
import { expect, test } from 'bun:test';
import { API, ask, BOTH, NOTHING, PAGE, pageAt, signIn } from './tenant-fetch-env';

const own = [
  '/api/list',
  '/api/v1/stats?q=1',
  'api/list',
  './api/list',
  ' /api/list',
  '\t/api/list',
  '/a\npi/list',
  `${PAGE}/api/list`,
  `${PAGE.toUpperCase().replace('HTTPS', 'https')}/api/list`,
  `${PAGE}:443/api/list`,
  `//studio.buildwithoracle.com/api/list`,
  `${API}/api/list`,
  `${API}/x/../api/list`,
  ` ${API}/api/list`,
  `http:\\\\localhost:47778\\api\\list`,
];

for (const url of own) {
  test(`the arra server's own /api keeps the space name and token: ${JSON.stringify(url)}`, async () => {
    signIn();
    expect(await ask(url)).toEqual(BOTH);
  });
}

test('outside /api nothing rides, on either origin', async () => {
  signIn();
  for (const url of ['/assets/app.js', '/apix/list', '/api/../assets/app.js', `${API}/files/x`, `${PAGE}/`]) expect(await ask(url)).toEqual(NOTHING);
});

test('a relative URL is read from the page it is on', async () => {
  signIn();
  pageAt(`${PAGE}/tools/config`);
  expect(await ask('/api/list')).toEqual(BOTH);
  expect(await ask('api/list')).toEqual(NOTHING); // the browser asks /tools/api/list
  pageAt(`${PAGE}/`);
});

test('the list of spaces is asked with the token and no space name, and a query string does not change that', async () => {
  signIn();
  expect(await ask('/api/v1/tenants')).toEqual({ tenant: null, token: 'space-token' });
  expect(await ask('/api/list?from=/api/tenants')).toEqual(BOTH);
});
