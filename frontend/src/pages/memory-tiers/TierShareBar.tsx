import { useT } from '@ui-oracle/shared-ui';
import type { Tier, TierCounts } from '../../api/tiers';
import { countOf, mainTabs } from './tiersModel';
import { pctLabel, shares, tcStyle } from './tierColor';

/** A thin stacked bar of each tier's share of all notes, with a legend: name · percent, then the total (Paper D2). */
export function TierShareBar({ tiers, counts }: { tiers: Tier[]; counts: TierCounts | null }) {
  const t = useT();
  if (!counts) return null;
  const rows = shares(mainTabs(tiers).map((tier) => ({ key: tier.key, label: tier.label, color: tier.color, count: countOf(tier.key, counts) ?? 0 })));
  if (!rows.length) return null;
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return (
    <div className="mb-4 flex flex-col gap-2" data-tier-share>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded" role="img" aria-label={t('tiers.shareLabel', { total: total.toLocaleString('en-US') })}>
        {rows.map((r) => <span key={r.key} style={{ flex: `${r.count} 1 0`, minWidth: 4, background: r.color }} />)}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {rows.map((r) => (
          <span key={r.key} className="tt-tab inline-flex items-center gap-1.5" style={tcStyle(r.color)}>
            <span aria-hidden="true" className="inline-block size-2 rounded-sm" style={{ background: r.color }} />
            <span className="tt-count font-semibold">{r.label}</span>
            <span className="font-mono text-text-muted">{pctLabel(r.pct)}</span>
          </span>
        ))}
        <span className="text-text-muted">{t('tiers.shareTotal', { total: total.toLocaleString('en-US') })}</span>
      </div>
    </div>
  );
}
