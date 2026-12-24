// An admin can lift a disable (#3388): POST /api/tenants with `active` reaches every stored spelling of the id, in
// whichever case the admin names the space, and the space takes an ingest again.
import { afterAll, expect, test } from 'bun:test';
import { ingest, kit, plant, statusOf, upsert } from '@tests/_support/space-status-kit.ts';

afterAll(kit.cleanup);

test('re-enable: both rows active again, ingest accepted', async () => {
  plant('Blue', 'disabled');
  plant('blue', 'active');
  expect(await ingest('blue')).toBe(400);

  const enabled = await upsert({ id: 'Blue', status: 'active' });
  expect(enabled.body.tenant).toMatchObject({ id: 'blue', status: 'active' });
  expect(statusOf('Blue')).toBe('active');
  expect(statusOf('blue')).toBe('active');
  expect(await ingest('blue')).toBe(200);
});

test('the status of another space is not touched', async () => {
  plant('Cedar', 'disabled');
  await upsert({ id: 'blue', status: 'active' });
  expect(statusOf('Cedar')).toBe('disabled');
});
