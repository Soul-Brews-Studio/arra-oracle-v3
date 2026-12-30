import { useEffect, useState } from 'react';
import { PageShell } from '@ui-oracle/shared-ui';
import { getHomeStats } from '../api/allSpacesStats';
import type { HomeStats } from '../api/allSpacesStats';
import { SearchBox } from '../components/SearchBox';
import { TotalsStrip } from '../components/overview/TotalsStrip';
import { ActivityBody } from '../components/activity/ActivityBody';

/**
 * The Advanced home (Nat 2026-12-21): the search box on top, then how many records and documents there are, then
 * Activity. The old Summary page moved to System (/system/summary).
 */
export function Home() {
  const [stats, setStats] = useState<HomeStats | null>(null);
  useEffect(() => {
    getHomeStats().then(setStats).catch(() => setStats(null));
  }, []);
  return (
    <PageShell width="wide">
      <SearchBox />
      <TotalsStrip stats={stats?.stats ?? null} spaces={stats?.spaces} />
      <ActivityBody />
    </PageShell>
  );
}
