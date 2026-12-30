// #3388: the gate refuses a write by its method, and a plugin route may store on GET (a GET route answers HEAD too).
// Such a request runs marked "may not create its space", and the plugin host refuses the store: a caller who is not an
// admin cannot make a space through a plugin's read route either. An admin's request, and a known space, store as before.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';
import { STORE_ROUTE, storePluginDir } from '@tests/_support/space-create-plugin.ts';

const master = secret('master');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master }, [storePluginDir()]);

test('GET of a plugin route that stores, as a non-admin under an unknown space: nothing stored, no space made', async () => {
  const res = await server.ask('GET', STORE_ROUTE, asSpace('ghost-get'));
  expect(res.status, res.text).toBe(200);
  expect(res.json.stored).toBe(0);
  expect(res.json.refused).toContain('host.documents.put is refused: space "ghost-get" does not exist on this server; an admin creates it');
  expect(server.rows('ghost-get')).toEqual([0, 0]);
});

test('HEAD of the same route makes no space', async () => {
  const res = await server.ask('HEAD', STORE_ROUTE, asSpace('ghost-head'));
  expect(res.status, res.text).toBe(200);
  expect(server.rows('ghost-head')).toEqual([0, 0]);
});

test('so a later write by a non-admin under that id is still refused', async () => {
  expect((await server.learn(asSpace('ghost-get'))).status).toBe(403);
  expect(server.rows('ghost-get')).toEqual([0, 0]);
});

test('POST of the route is answered by the gate', async () => {
  const res = await server.ask('POST', STORE_ROUTE, asSpace('ghost-post'), {});
  expect(res.status, res.text).toBe(403);
  expect(server.rows('ghost-post')).toEqual([0, 0]);
});

test('the admin GET stores, and makes the space', async () => {
  const res = await server.ask('GET', STORE_ROUTE, { ...asSpace('boss-co'), ...bearer(master) });
  expect(res.json, res.text).toEqual({ stored: 1 });
  expect(server.rows('boss-co')).toEqual([1, 1]);
});

test('a non-admin GET under a space this server knows, and under the default space, stores as before', async () => {
  server.addSpaceRow('row-co');
  expect((await server.ask('GET', STORE_ROUTE, asSpace('row-co'))).json).toEqual({ stored: 1 });
  expect((await server.ask('GET', STORE_ROUTE)).json).toEqual({ stored: 1 });
  expect(server.rows('row-co')[1]).toBe(1);
});
