// With the cors middleware switched off (ORACLE_DISABLE_MIDDLEWARE=cors) no answer carries CORS headers, and the store-admin gate's
// denial follows: it carries what an allowed answer on the route carries, never more (#3388).
import { expect, test } from 'bun:test';
import { HOSTED, mount } from './mounted.ts';

const { ask, write } = await mount({ ORACLE_DISABLE_MIDDLEWARE: 'cors' });
const BOX = 'localhost:47778';
const page = { origin: HOSTED, 'sec-fetch-site': 'cross-site' };

test('an allowed answer and the denial both carry no Access-Control-Allow-Origin', async () => {
  const allowed = await ask('GET', '/api/v1/settings', BOX, page);
  const denied = await write(BOX, page);
  expect([allowed.status, allowed.headers.get('access-control-allow-origin')]).toEqual([200, null]);
  expect([denied.status, denied.headers.get('access-control-allow-origin')]).toEqual([403, null]);
});
