/** #3388: a Request or URL object is judged the same way as a string: by the origin it is sent to. */
import { expect, test } from 'bun:test';
import { API, ask, BOTH, NOTHING, PAGE, signIn } from './tenant-fetch-env';

const OTHER = 'other-site.example';

test('a Request to another site gets no space name and no token', async () => {
  signIn();
  for (const url of [`https://${OTHER}/api/x`, ` https://${OTHER}/api/x`, `ht\ntps://${OTHER}/api/x`, `https:\\\\${OTHER}/api/x`, `https://localhost:47778@${OTHER}/api/x`]) {
    expect(await ask(new Request(url))).toEqual(NOTHING);
    expect(await ask(new Request(url, { method: 'POST', body: '{}' }))).toEqual(NOTHING);
    expect(await ask(new URL(url.trim()))).toEqual(NOTHING);
  }
});

test('a Request to the arra server keeps both, and keeps its own headers', async () => {
  signIn();
  expect(await ask(new Request(`${API}/api/list`))).toEqual(BOTH);
  expect(await ask(new Request(`${PAGE}/api/list`, { method: 'POST', body: '{}' }))).toEqual(BOTH);
  expect(await ask(new URL(`${API}/api/list`))).toEqual(BOTH);
  expect(await ask(new Request(`${API}/api/x`, { headers: { 'X-Oracle-Tenant': 'birch' } }))).toEqual({ tenant: 'birch', token: 'space-token' });
});

test('a Request is read by its path, not by what its query string says', async () => {
  signIn();
  expect(await ask(new Request(`${API}/api/list?from=/api/tenants`))).toEqual(BOTH);
  expect(await ask(new Request(`${API}/api/v1/tenants?x=1`))).toEqual({ tenant: null, token: 'space-token' });
});
