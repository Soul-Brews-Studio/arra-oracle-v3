import { useCallback, useEffect, useState } from 'react';
import { EmptyState, PageHeader, PageShell, UI, useT } from '@ui-oracle/shared-ui';
import { getFederation, type FederationView } from '../../api/federation';
import { sortPeers } from './federationModel';
import { PeerCard } from './PeerCard';

/**
 * Settings > Federation (issue #3170 step 4). Per paired oracle: which tiers it may search and how many notes they
 * hold, and its last calls on /mcp (the peer:<name> audit rows). Read-only: sharing is set per tier in Memory tiers,
 * pairing in the Signal plugin.
 */
export function FederationPage({ load = getFederation }: { load?: () => Promise<FederationView> } = {}) {
  const t = useT();
  const [view, setView] = useState<FederationView | null>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try { setView(await load()); setError(''); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  }, [load]);
  useEffect(() => { void refresh(); }, [refresh]);
  return <FederationBody view={view} error={error} onRetry={refresh} t={t} />;
}

type T = ReturnType<typeof useT>;

/** The page without its loading, so a test can draw it from a fixed view. */
export function FederationBody({ view, error, onRetry, t }: { view: FederationView | null; error: string; onRetry: () => void; t: T }) {
  return (
    <PageShell>
      <PageHeader title={t('federation.title')} subtitle={t('federation.subtitle')} />
      {error && (
        <div role="alert" className="mb-4 flex items-center gap-3 rounded-lg border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          <span className="flex-1">{t('federation.loadError', { error })}</span>
          <button type="button" className={UI.btn} onClick={onRetry}>{t('federation.retry')}</button>
        </div>
      )}
      {view && view.everyone.length > 0 && (
        <p className="mb-4 text-sm text-text-secondary">{t('federation.everyone', { tiers: view.everyone.map((tier) => tier.label).join(', ') })}</p>
      )}
      {view && view.peers.length === 0 && <EmptyState title={t('federation.empty')} />}
      {view && view.peers.length > 0 && <div className="grid gap-4">{sortPeers(view.peers).map((peer) => <PeerCard key={peer.name} peer={peer} />)}</div>}
    </PageShell>
  );
}
