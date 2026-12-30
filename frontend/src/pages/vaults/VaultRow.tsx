import { formatN, useT } from '@ui-oracle/shared-ui';
import type { Vault } from '../../api/vaults';
import { holds, orgOf, repoOf, share } from './model';

/** The lanes: the same widths in the header and in every row, so the columns line up down the page. */
export const LANES = 'grid grid-cols-[28px_minmax(0,1fr)_96px_96px_196px_minmax(0,230px)] items-center gap-x-4';

export function VaultRow({ vault, picked, onToggle }: { vault: Vault; picked: boolean; onToggle: (project: string) => void }) {
  const t = useT();
  const pct = Math.round(share(vault) * 100);
  const color = pct === 0 ? 'text-[#34D399]' : 'text-[#F5A524]';
  return (
    <div role="row" data-vault={vault.project} data-picked={picked || undefined}
      className={`${LANES} border-b border-border px-4 py-3 ${picked ? 'bg-accent/[0.07]' : 'hover:bg-white/[0.02]'}`}>
      <input type="checkbox" className="checkbox checkbox-sm" aria-label={repoOf(vault.project)} checked={picked} onChange={() => onToggle(vault.project)} />
      <div className="min-w-0">
        <div className="truncate text-[15px] font-semibold text-text-primary">{repoOf(vault.project)}</div>
        <div className="truncate font-mono text-xs text-text-muted">{t('vaults.row.meta', { org: orgOf(vault.project), clones: vault.clones, links: vault.links })}</div>
      </div>
      <div data-lane="own" className="text-right text-[15px] font-medium tabular-nums text-[#34D399]">{formatN(vault.files)}</div>
      <div data-lane="indexed" className="text-right text-[15px] tabular-nums text-text-primary">{formatN(vault.indexed)}</div>
      <div data-lane="clones" className="flex items-center gap-3">
        <div className="h-1.5 w-[120px] shrink-0 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
          <div className={`h-full rounded-full ${pct === 0 ? 'bg-[#34D399]' : 'bg-[#F5A524]'}`} style={{ width: `${pct}%` }} />
        </div>
        <span className={`text-[13px] font-medium tabular-nums ${color}`}>{pct}%</span>
      </div>
      <div data-lane="holds" className="truncate text-[13px] text-text-secondary">{holds(vault)}</div>
    </div>
  );
}
