import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_VIEWS, TIERS_CHANGED, tiersClient, type Tier, type TierCounts, type TiersClient, type TierViews } from '../../api/tiers';

export interface TiersState {
  tiers: Tier[] | null;
  views: TierViews;
  humanMove: boolean;
  counts: TierCounts | null;
  error: string;
  reload: () => void;
}

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The tier list and its counts, reloaded whenever the editor saves or a card moves (api/tiers.ts TIERS_CHANGED). */
export function useTiers(client: TiersClient = tiersClient): TiersState {
  const [tiers, setTiers] = useState<Tier[] | null>(null);
  const [views, setViews] = useState<TierViews>(DEFAULT_VIEWS);
  const [humanMove, setHumanMove] = useState(false);
  const [counts, setCounts] = useState<TierCounts | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    window.addEventListener(TIERS_CHANGED, reload);
    return () => window.removeEventListener(TIERS_CHANGED, reload);
  }, [reload]);

  useEffect(() => {
    let live = true;
    // Counts are a nicety: the tabs still draw without them (a slow count over 524k rows must not hide the tabs).
    client.tiers().then((payload) => { if (live) { setTiers(payload.tiers); setViews(payload.views); setHumanMove(payload.humanMove); setError(''); } }, (cause) => { if (live) setError(messageOf(cause)); });
    client.counts().then((c) => { if (live) setCounts(c); }, () => {});
    return () => { live = false; };
  }, [client, tick]);

  return { tiers, views, humanMove, counts, error, reload };
}
