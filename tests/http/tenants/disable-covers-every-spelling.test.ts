// An admin who disables a space disables it (#3388): the status reaches every row an earlier build stored for the id
// (`Blue` next to `blue`), the next ingest is refused, and no row is moved or deleted.
import { afterAll, expect, test } from 'bun:test';
import { ingest, kit, plant, rowCount, statusOf, upsert } from '@tests/_support/space-status-kit.ts';

afterAll(kit.cleanup);

test('disable, then ingest: refused, with only an old `Blue` row to begin with', async () => {
  plant('Blue', 'active');
  expect(await ingest('blue')).toBe(200);
  const before = rowCount();

  const disabled = await upsert({ id: 'blue', status: 'disabled' });
  expect(disabled.status).toBe(200);
  expect(disabled.body.tenant).toMatchObject({ id: 'blue', status: 'disabled' });
  expect(statusOf('Blue')).toBe('disabled');
  expect(statusOf('blue')).toBe('disabled');
  expect(rowCount()).toBeGreaterThanOrEqual(before); // nothing was deleted: `Blue` is still there

  for (const space of ['blue', 'Blue']) expect(await ingest(space)).toBe(400);
});
