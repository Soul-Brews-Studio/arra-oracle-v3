// The denial's CORS headers are for allow-listed origins only (#3388): an Origin that is not on the list gets the 403 with no
// Access-Control-* header at all, as on every other route, and a 401 (a credential is configured, none sent) follows the same rule.
import { expect, test } from 'bun:test';
import { HOSTED, mount } from './mounted.ts';

const { write } = await mount({ ARRA_ADMIN_LOGINS: 'boss@acme.test' });
const BOX = 'localhost:47778';
const acHeaders = (res: Response) => [...res.headers.keys()].filter((name) => name.toLowerCase().startsWith('access-control-'));

for (const origin of ['https://evil.example', 'http://localhost:9999', 'https://buildwithoracle.com.evil.example', 'null']) {
  test(`a denial to Origin ${origin} carries no Access-Control header`, async () => {
    const denied = await write(BOX, { origin, 'sec-fetch-site': 'cross-site' });
    expect(denied.status).toBe(401);
    expect(acHeaders(denied)).toEqual([]);
  });
}

test('no Origin (a CLI): the denial carries no Access-Control header', async () => {
  const denied = await write(BOX);
  expect([denied.status, acHeaders(denied)]).toEqual([401, []]);
});

test('the 401 to an allow-listed Origin is readable, and names that Origin only', async () => {
  const denied = await write(BOX, { origin: HOSTED, 'sec-fetch-site': 'cross-site' });
  expect([denied.status, denied.headers.get('access-control-allow-origin')]).toEqual([401, HOSTED]);
});
