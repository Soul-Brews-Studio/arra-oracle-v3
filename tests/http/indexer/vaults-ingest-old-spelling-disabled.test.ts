// A space an admin disabled under the case an earlier build stored (`Blue`) stays refused when an active `blue` row
// exists too (#3388): a disable follows the space, it is not out-voted by another spelling of the id.
import { afterAll, expect, test } from 'bun:test';
import { ingest, kit, plant } from '@tests/_support/space-status-kit.ts';

afterAll(kit.cleanup);

test('Blue disabled + blue active: no ingest into the space, under any case', async () => {
  plant('Blue', 'disabled');
  plant('blue', 'active');
  for (const space of ['blue', 'Blue', 'BLUE']) expect(await ingest(space)).toBe(400);
  expect(kit.files('blue')).toEqual([]);
});

test('a space with one active row still ingests', async () => {
  plant('cedar', 'active');
  expect(await ingest('cedar')).toBe(200);
});
