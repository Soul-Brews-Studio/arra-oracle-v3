// Under "Everything" the home's totals are the sum over every space, not the default space alone.
import { calls, fakeBackend } from './home-stats-kit';
import { beforeAll, expect, test } from 'bun:test';
import { setTenant } from '@ui-oracle/shared-ui';
import { getHomeStats } from '../allSpacesStats';

beforeAll(() => { fakeBackend(); setTenant('*'); });

test('tenant * adds the default space and every organisation, and counts the spaces', async () => {
  const { stats, spaces } = await getHomeStats();
  expect(stats.total).toBe(21100);
  expect(stats.by_type).toEqual({ learning: 12660, retro: 6330, principle: 2110 });
  expect(spaces).toBe(3); // 1 own space + 2 organisations
  expect(calls.filter((c) => c.includes('/api/v1/stats')).length).toBe(2); // one stats call per organisation
});
