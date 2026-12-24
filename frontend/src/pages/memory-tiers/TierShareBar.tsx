import { useT } from '@ui-oracle/shared-ui';
import type { Tier, TierCounts } from '../../api/tiers';
import { countOf, mainTabs } from './tiersModel';
import { pctLabel, shares } from './tierColor';

/** One quiet line: a thin bar of each tier's share, then its legend, name · percent, and the total (Paper D2). The tier on screen keeps its colour, the others step back. */
export function TierShareBar({ tiers, counts, active }: { tiers: Tier[]; counts: TierCounts | null; active: string }) {
  const t = useT();
  if (!counts) return null;
  const rows = shares(mainTabs(tiers).map((tier) => ({ key: tier.key, label: tier.label, color: tier.color, count: countOf(tier.key, counts) ?? 0 })));
  if (!rows.length) return null;
  const total = rows.reduce((sum, r) => sum + r.count, 0).toLocaleString('en-US');
  const back = (key: string) => (key !== active && rows.some((r) => r.key === active) ? 0.6 : 1);
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-text-muted" data-tier-share>
      <div className="flex h-1.5 min-w-40 flex-1 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={t('tiers.shareLabel', { total })}>
        {rows.map((r) => <span key={r.key} style={{ flex: `${r.count} 1 0`, minWidth: 4, background: r.color, opacity: back(r.key) }} />)}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {rows.map((r) => (
          <span key={r.key} className={`inline-flex items-center gap-1.5 ${r.key === active ? 'font-semibold text-text-primary' : ''}`}>
            <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ background: r.color, opacity: back(r.key) }} />
            {r.label} <span className="font-normal tabular-nums text-text-muted">{pctLabel(r.pct)}</span>
          </span>
        ))}
        <span>{t('tiers.shareTotal', { total })}</span>
      </div>
    </div>
  );
}
