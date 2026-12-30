// POST /api/tenants with no status keeps what the space has (#3388): a rename does not lift a disable, under any stored
// spelling. A space that is new starts active.
import { afterAll, expect, test } from 'bun:test';
import { ingest, kit, plant, statusOf, upsert } from '@tests/_support/space-status-kit.ts';

afterAll(kit.cleanup);

test('a rename of a disabled space leaves it disabled, and ingest stays refused', async () => {
  plant('Blue', 'disabled');
  plant('blue', 'active');
  const renamed = await upsert({ id: 'blue', name: 'Blue team' });
  expect(renamed.body.tenant).toMatchObject({ id: 'blue', status: 'disabled' });
  expect(statusOf('Blue')).toBe('disabled');
  expect(statusOf('blue')).toBe('disabled');
  expect(await ingest('blue')).toBe(400);
});

test('a rename of an active space leaves it active', async () => {
  plant('cedar', 'active');
  const renamed = await upsert({ id: 'Cedar', name: 'Cedar team' });
  expect(renamed.body.tenant).toMatchObject({ id: 'cedar', status: 'active' });
});

test('a new space with no status starts active', async () => {
  const made = await upsert({ id: 'fern' });
  expect(made.body.tenant).toMatchObject({ id: 'fern', status: 'active' });
});
