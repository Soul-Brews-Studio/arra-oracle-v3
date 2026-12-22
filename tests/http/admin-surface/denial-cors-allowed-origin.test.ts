// A store-admin denial answered to an allow-listed Origin carries the CORS headers an allowed answer on the same route carries (#3388).
// Without them the browser hides the status and the message from the page and reports a network error.
import { expect, test } from 'bun:test';
import { DEV, HOSTED, mount } from './mounted.ts';

const { ask, write } = await mount();
const BOX = 'localhost:47778';
const CORS = ['access-control-allow-origin', 'access-control-allow-credentials', 'access-control-allow-methods', 'access-control-allow-headers'];
const cors = (res: Response) => Object.fromEntries(CORS.map((name) => [name, res.headers.get(name)]));

const WRITES = ['/api/v1/settings/tools/toggle', '/api/v1/settings', '/api/v1/plugins/some-plugin/toggle', '/api/v1/plugins/install',
  '/api/v1/vector/config', '/api/v1/tenants', '/api/v1/indexer/start'];

for (const path of WRITES) {
  test(`POST ${path} from the hosted Studio: 403 with the message, readable cross-origin`, async () => {
    const page = { origin: HOSTED, 'sec-fetch-site': 'cross-site' };
    const allowed = await ask('GET', '/api/v1/settings', BOX, page);
    const denied = await write(BOX, page, path);
    expect(denied.status).toBe(403);
    expect(((await denied.json()) as any).error).toContain('another site');
    expect(allowed.headers.get('access-control-allow-origin')).toBe(HOSTED);
    expect(cors(denied)).toEqual(cors(allowed));
    expect(denied.headers.get('vary') ?? '').toContain('Origin');
  });
}

test('the Vite dev page gets the same: 403 it can read', async () => {
  const denied = await write(BOX, { origin: DEV, 'sec-fetch-site': 'same-site' });
  expect([denied.status, denied.headers.get('access-control-allow-origin')]).toEqual([403, DEV]);
});
