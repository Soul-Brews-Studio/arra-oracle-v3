/**
 * #3388: deciding by where the request really goes must not lose the requests that do go to the arra server. Its own
 * /api still carries the space name and token, in every way a page writes it: here the hosted Studio, whose arra is another
 * origin than the page. Studio served by arra itself: tenant-token-by-server.test.ts.
 */
import { expect, test } from 'bun:test';
import { API, ask, BOTH, last, NOTHING, PAGE, pageAt, signIn } from './tenant-fetch-env';

const own = [
  `${API}/api/list`,
  `${API}/api/v1/stats?q=1`,
  `${API}/x/../api/list`,
  ` ${API}/api/list`,
  `HTTP://LOCALHOST:47778/api/list`,
  `http:\\\\localhost:47778\\api\\list`,
];

for (const url of own) {
  test(`the arra server's own /api keeps the space name and token: ${JSON.stringify(url)}`, async () => {
    signIn();
    expect(await ask(url)).toEqual(BOTH);
    expect(last.mark).toBeNull(); // the page is from elsewhere: the mark of this server's own Studio does not ride along
  });
}

test('outside /api nothing rides, on either origin', async () => {
  signIn();
  for (const url of ['/assets/app.js', '/apix/list', '/api/../assets/app.js', `${API}/files/x`, `${PAGE}/`]) expect(await ask(url)).toEqual(NOTHING);
});

test('the hosted page is not the arra server: its own /api gets neither', async () => {
  signIn();
  for (const url of ['/api/list', 'api/list', `${PAGE}/api/list`]) expect(await ask(url)).toEqual(NOTHING);
});

test('a dev server on this computer hands /api on to the local arra, so a relative URL carries both, read from the page it is on', async () => {
  signIn();
  pageAt('http://localhost:3000/tools/config');
  expect(await ask('/api/list')).toEqual(BOTH);
  expect(await ask('api/list')).toEqual(NOTHING); // the browser asks /tools/api/list
  pageAt(`${PAGE}/`);
});

test('the list of spaces is asked with the token and no space name, and a query string does not change that', async () => {
  signIn();
  expect(await ask(`${API}/api/v1/tenants`)).toEqual({ tenant: null, token: 'space-token' });
  expect(await ask(`${API}/api/list?from=/api/tenants`)).toEqual(BOTH);
});
