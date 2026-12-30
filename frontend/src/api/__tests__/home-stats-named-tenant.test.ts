// A named space keeps its own stats: nothing is added up.
import { calls, fakeBackend } from './home-stats-kit';
import { beforeAll, expect, test } from 'bun:test';
import { setTenant } from '@ui-oracle/shared-ui';
import { getHomeStats } from '../allSpacesStats';

beforeAll(() => { fakeBackend(); setTenant('acme'); });

test('a named tenant answers with the one stats call and no space count', async () => {
  const { stats, spaces } = await getHomeStats();
  expect(stats.total).toBe(100); // the fake serves /api/stats; the wrapper adds the header in the browser
  expect(spaces).toBeUndefined();
  expect(calls.some((c) => c.includes('/api/v1/tenants'))).toBe(false);
});
