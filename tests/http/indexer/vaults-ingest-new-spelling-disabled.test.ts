// The other row order (#3388): the lowercased row is the disabled one and an old `Blue` row still says active. The old
// row does not open the space.
import { afterAll, expect, test } from 'bun:test';
import { ingest, kit, plant } from '@tests/_support/space-status-kit.ts';

afterAll(kit.cleanup);

test('blue disabled + Blue active: no ingest into the space, under any case', async () => {
  plant('blue', 'disabled');
  plant('Blue', 'active');
  for (const space of ['blue', 'Blue', 'BLUE']) expect(await ingest(space)).toBe(400);
  expect(kit.files('blue')).toEqual([]);
});
