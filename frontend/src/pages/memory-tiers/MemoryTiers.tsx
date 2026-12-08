import { PageShell, useT } from '@ui-oracle/shared-ui';
import { useSearchParams } from 'react-router-dom';
import { tiersClient, type TiersClient } from '../../api/tiers';
import { TierHeader } from './TierHeader';
import { TierTabs } from './TierTabs';
import { OffTier, SkeletonCards } from './TierStates';
import { TierView } from './TierView';
import { useTiers } from './useTiers';
import { isOff, resolveTier } from './tiersModel';

/** /memory?tier=<key>: the tier tabs in the header tray and the cards of the tier they name. */
export function MemoryTiers({ client = tiersClient }: { client?: TiersClient }) {
  const t = useT();
  const [params] = useSearchParams();
  const { tiers, views, counts, error } = useTiers(client);
  if (!tiers) {
    return (
      <PageShell width="wide">
        {error ? <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p> : <SkeletonCards />}
      </PageShell>
    );
  }
  const view = resolveTier(params.get('tier'), tiers);
  const off = isOff(view, tiers);
  const tier = tiers.find((candidate) => candidate.key === view);
  return (
    <PageShell width="wide">
      <TierTabs tiers={tiers} counts={counts} active={view} supersededOn={views.superseded.enabled} />
      {off && tier
        ? <><TierHeader title={tier.label} color={tier.color} subtitle={t('tiers.offHint')} /><OffTier title={tier.label} tierKey={tier.key} /></>
        : <TierView key={view} client={client} tiers={tiers} counts={counts} view={view} />}
    </PageShell>
  );
}
