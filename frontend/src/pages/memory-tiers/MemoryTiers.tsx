import { PageShell, useBase, useT, withBase } from '@ui-oracle/shared-ui';
import { Navigate, useSearchParams } from 'react-router-dom';
import { tiersClient, type TiersClient } from '../../api/tiers';
import { TierHeader } from './TierHeader';
import { TierTabs } from './TierTabs';
import { TierShareBar } from './TierShareBar';
import { OffTier, SkeletonCards } from './TierStates';
import { TierView } from './TierView';
import { useTiers } from './useTiers';
import { isOff, newNoteTarget, resolveTier } from './tiersModel';

/** /memory?tier=<key>: the tier tabs in the header tray and the cards of the tier they name. */
export function MemoryTiers({ client = tiersClient }: { client?: TiersClient }) {
  const t = useT();
  const [params] = useSearchParams();
  const base = useBase();
  const { tiers, views, humanMove, counts, error } = useTiers(client);
  if (!tiers) {
    return (
      <PageShell width="wide">
        {error ? <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p> : <SkeletonCards />}
      </PageShell>
    );
  }
  const view = resolveTier(params.get('tier'), tiers);
  // ?new=1 (from /learn) opens the panel where people may write: this tab, else the first such tier, else none (the page then
  // shows its "Written by agents" note). Agents-only tiers are never the target.
  if (params.get('new') === '1') {
    const target = newNoteTarget(tiers, view);
    if (target !== view) return <Navigate to={withBase(base, target ? `/memory?tier=${target}&new=1` : `/memory?tier=${view}`)} replace />;
  }
  const off = isOff(view, tiers);
  const tier = tiers.find((candidate) => candidate.key === view);
  // The title block first, the tier tabs and share bar under it (like SidebarLayout: PageHeader above its pills), so the
  // h1 sits where every other page's does (grid review 2026-12-21: it was 110 px lower, under the tabs and the bar).
  const tabs = (
    <>
      <TierTabs tiers={tiers} counts={counts} active={view} supersededOn={views.superseded.enabled} />
      <TierShareBar tiers={tiers} counts={counts} active={view} />
    </>
  );
  return (
    <PageShell width="wide">
      {off && tier
        ? <><TierHeader title={tier.label} color={tier.color} subtitle={t('tiers.offHint')} />{tabs}<OffTier title={tier.label} tierKey={tier.key} /></>
        : <TierView key={view} client={client} tiers={tiers} counts={counts} view={view} humanMove={humanMove} tabs={tabs} />}
    </PageShell>
  );
}
