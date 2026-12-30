// #3388: on a server with ARRA_API_KEY a caller with no credential gets the auth layer's 401 for every space id, the
// same answer byte for byte, so a write does not tell which ids exist (a read never did). Nothing is stored.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';
import { STORE_ROUTE, storePluginDir } from '@tests/_support/space-create-plugin.ts';

const key = secret('key');
const server = await mount({ ARRA_API_KEY: key }, [storePluginDir()]);
server.addSpaceRow('hush');
const answer = (res: { status: number; text: string }) => [res.status, res.text];

for (const [method, path] of [['POST', '/api/v1/learn'], ['PUT', '/api/v1/learn/some-id'], ['DELETE', '/api/v1/learn/some-id'], ['POST', STORE_ROUTE], ['POST', '/mcp']]) {
  test(`${method} ${path} with no credential: the same 401 for a space that exists and one that does not`, async () => {
    const known = await server.ask(method, path, asSpace('hush'), { pattern: 'a note' });
    const unknown = await server.ask(method, path, asSpace('nope'), { pattern: 'a note' });
    expect(known.status, known.text).toBe(401);
    expect(known.json.error).toBe('api_key_auth_required');
    expect(answer(unknown)).toEqual(answer(known));
  });
}

test('a wrong key is the same 401 for both, too', async () => {
  const wrong = bearer(secret('wrong'));
  const known = await server.learn({ ...asSpace('hush'), ...wrong });
  expect(known.status).toBe(401);
  expect((await server.learn({ ...asSpace('nope'), ...wrong })).status).toBe(401);
});

test('nothing was stored and no space was made', () => {
  expect(server.rows('nope')).toEqual([0, 0]);
  expect(server.rows('hush')).toEqual([1, 0]);
});

test('an open path (no key needed) still answers 403 for an unknown space', async () => {
  const res = await server.ask('POST', '/api/v1/connect/token', asSpace('nope'), {});
  expect(res.status, res.text).toBe(403);
  expect(res.json.error).toContain('space "nope" does not exist on this server');
});

test('the key is the admin: it writes under a new id', async () => {
  expect((await server.learn({ ...asSpace('fresh-co'), ...bearer(key) })).status).toBe(200);
  expect(server.rows('fresh-co')).toEqual([1, 1]);
});
