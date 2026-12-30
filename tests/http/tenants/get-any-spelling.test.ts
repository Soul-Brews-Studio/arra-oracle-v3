// GET /api/tenants/:id finds the space under any case of its id (#3388): the lowercased row where there is one, an old
// row where there is none, and never `active` while one stored spelling is disabled. The list follows the same rule.
import { afterAll, expect, test } from 'bun:test';
import { get, kit, list, plant } from '@tests/_support/space-status-kit.ts';

afterAll(kit.cleanup);

test('a space stored only as `Cedar` is found as cedar and CEDAR', async () => {
  plant('Cedar', 'active');
  for (const id of ['cedar', 'Cedar', 'CEDAR']) {
    const found = await get(id);
    expect(found.status).toBe(200);
    expect(found.body.tenant).toMatchObject({ id: 'Cedar', status: 'active' });
  }
});

test('the lowercased row is the one shown, and a disabled spelling shows through it', async () => {
  plant('Blue', 'disabled');
  plant('blue', 'active');
  for (const id of ['blue', 'Blue']) expect((await get(id)).body.tenant).toMatchObject({ id: 'blue', status: 'disabled' });
  expect((await list()).filter((row) => row.id.toLowerCase() === 'blue').map((row) => row.status)).toEqual(['disabled', 'disabled']);
});

test('an id nobody stored is a 404', async () => {
  expect((await get('maple')).status).toBe(404);
});
