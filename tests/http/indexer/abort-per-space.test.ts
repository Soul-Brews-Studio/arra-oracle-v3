// The indexer's abort flag is one per space (#3388): a stop in one space does not cancel another's run, and a start in one
// space does not clear another's stop.
import { expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { getAbortFlag, setAbortFlag } from '@/routes/indexer/start.ts';
import stopRoute from '@/routes/indexer/stop.ts';
import { Elysia } from 'elysia';

const app = new Elysia().use(stopRoute);
const stop = (space: string | undefined) => runWithTenant(space, () => app.handle(new Request('http://local/api/indexer/stop', { method: 'POST' })));
const flag = (space: string | undefined) => runWithTenant(space, () => getAbortFlag());

test('a stop in blue aborts blue and nothing else', async () => {
  expect((await stop('blue')).status).toBe(200);
  expect(flag('blue')).toBe(true);
  expect(flag('cedar')).toBe(false);
  expect(flag(undefined)).toBe(false);
  runWithTenant('blue', () => setAbortFlag(false));
  expect(flag('blue')).toBe(false);
});

test('a start in cedar (flag reset) leaves the default space\'s stop standing', async () => {
  await stop(undefined);
  runWithTenant('cedar', () => setAbortFlag(false));
  expect(flag(undefined)).toBe(true);
  runWithTenant(undefined, () => setAbortFlag(false));
});
