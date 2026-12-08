import { PageShell, useT } from '@ui-oracle/shared-ui';
import { useSearchParams } from 'react-router-dom';
import { tiersClient, type TiersClient } from '../../api/tiers';
import { TierTabs } from './TierTabs';
import { TierView } from './TierView';
import { useTiers } from './useTiers';
import { resolveTier } from './tiersModel';

/** /memory?tier=<key>: the tier tabs in the header tray and the cards of the tier they name. */
export function MemoryTiers({ client = tiersClient }: { client?: TiersClient }) {
  const t = useT();
  const [params] = useSearchParams();
  const { tiers, views, counts, error } = useTiers(client);
  if (!tiers) {
    return (
      <PageShell width="wide">
        {error ? <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>
          : <div className="py-12 text-center text-sm text-text-secondary">{t('common.loading')}</div>}
      </PageShell>
    );
  }
  const view = resolveTier(params.get('tier'), tiers);
  return (
    <PageShell width="wide">
      <TierTabs tiers={tiers} counts={counts} active={view} supersededOn={views.superseded.enabled} />
      <TierView key={view} client={client} tiers={tiers} counts={counts} view={view} />
    </PageShell>
  );
}
