import type { TFunction } from '@ui-oracle/shared-ui';
import { EmptyState, PageHeader, PageShell, UI, formatN, pillClass, useT } from '@ui-oracle/shared-ui';
import type { Vault, VaultScan } from '../../api/vaults';
import { ActionBar, type ActionBarProps } from './ActionBar';
import { LANES, VaultRow } from './VaultRow';
import { PAGE_SIZE, summaryOf, type Chip, type Sort, type SortKey } from './model';

export interface VaultsViewProps {
  scan: VaultScan | null;
  status: 'loading' | 'ready' | 'error';
  agoSec: number;
  rows: readonly Vault[];
  counts: Record<Chip, number>;
  chip: Chip;
  sort: Sort;
  shown: number;
  picked: ReadonlySet<string>;
  bar: Omit<ActionBarProps, 'count' | 'files'> & { count: number; files: number };
  onChip: (chip: Chip) => void;
  onSort: (key: SortKey) => void;
  onToggle: (project: string) => void;
  onToggleAll: () => void;
  onMore: () => void;
  onScan: () => void;
}

function Big({ value, color, label, note }: { value: string; color: string; label: string; note: string }) {
  return (
    <div data-summary={label} className="min-w-0">
      <div className="text-[40px] font-bold leading-none tabular-nums" style={{ color }}>{value}</div>
      <div className="mt-2 text-[13px] text-text-secondary">{label}</div>
      <div className="text-xs text-text-muted">{note}</div>
    </div>
  );
}

const CHIPS: Chip[] = ['all', 'mostly', 'clean', 'notIndexed'];
// literal keys, so the translation check can read them
const chipLabel = (t: TFunction, chip: Chip) =>
  chip === 'all' ? t('vaults.chip.all') : chip === 'mostly' ? t('vaults.chip.mostly') : chip === 'clean' ? t('vaults.chip.clean') : t('vaults.chip.notIndexed');

/** The ψ Vaults page (design A, "Review table"): summary, chips, one row per vault, the action bar. Drawn from props only. */
export function VaultsView(p: VaultsViewProps) {
  const t = useT();
  const s = p.scan ? summaryOf(p.scan) : null;
  const header = (key: SortKey, label: string, align = '') => (
    <button type="button" data-sort={key} className={`${align} cursor-pointer border-none bg-transparent p-0 text-xs font-medium uppercase tracking-wide text-text-muted hover:text-text-primary`} onClick={() => p.onSort(key)}>
      {label}{p.sort.key === key ? (p.sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
    </button>
  );
  const allPicked = p.rows.length > 0 && p.rows.every((v) => p.picked.has(v.project));
  return (
    <PageShell width="wide">
      <PageHeader title={t('vaults.title')} subtitle={t('vaults.subtitle')}
        actions={<button type="button" className={UI.btn} onClick={p.onScan}>{t('vaults.scanAgain')}</button>} />
      {/* The roots are long absolute paths: their own line under the header, never inside the title row (it squeezed the title to one word a line on M6). The server sends them to its owner only; anyone else sees when it was scanned. */}
      {p.scan && <p data-scan-roots className="-mt-2 mb-5 truncate font-mono text-xs text-text-muted" title={p.scan.roots.join('\n') || undefined}>{p.scan.roots.length > 0 && `${p.scan.roots.join(' · ')} · `}{t('vaults.ago', { n: p.agoSec })}</p>}
      {p.status === 'loading' && <div className="py-12 text-center text-text-muted">{t('common.loading')}</div>}
      {p.status === 'error' && <EmptyState title={t('vaults.error')} />}
      {p.status === 'ready' && s && (<>
        <div className="mb-6 grid grid-cols-2 gap-6 md:grid-cols-4">
          <Big value={formatN(s.files)} color="#34D399" label={t('vaults.sum.own')} note={t('vaults.sum.vaults', { n: formatN(s.vaults) })} />
          <Big value={formatN(s.indexed)} color="#E8E8EA" label={t('vaults.sum.indexed')} note="" />
          <Big value={`${s.noisePct}%`} color={s.noise > 0 ? '#F5A524' : '#34D399'} label={t('vaults.sum.clones', { n: formatN(s.noise) })} note="" />
          <Big value={formatN(s.links)} color="#E8E8EA" label={t('vaults.sum.links')} note={t('vaults.sum.notFollowed')} />
        </div>
        <div role="tablist" className="mb-3 flex flex-wrap items-center gap-1.5">
          {CHIPS.map((key) => (
            <button key={key} type="button" role="tab" aria-selected={p.chip === key} data-chip={key} className={pillClass(p.chip === key)} onClick={() => p.onChip(key)}>
              {chipLabel(t, key)} <span className="tabular-nums opacity-70">{formatN(p.counts[key])}</span>
            </button>
          ))}
        </div>
        <div role="table" className="overflow-x-auto rounded-lg border border-border">
          <div className="min-w-[860px]">
            <div role="row" className={`${LANES} border-b border-border px-4 py-2`}>
              <input type="checkbox" className="checkbox checkbox-sm" aria-label={t('vaults.pickAll')} checked={allPicked} onChange={p.onToggleAll} />
              {header('project', t('vaults.col.vault'))}
              {header('files', t('vaults.col.own'), 'text-right')}
              {header('indexed', t('vaults.col.indexed'), 'text-right')}
              {header('share', t('vaults.col.clones'), 'text-left')}
              {header('areas', t('vaults.col.holds'), 'text-left')}
            </div>
            {p.rows.slice(0, p.shown).map((v) => <VaultRow key={v.project} vault={v} picked={p.picked.has(v.project)} onToggle={p.onToggle} />)}
            {p.rows.length === 0 && <div className="py-10 text-center text-text-muted">{t('vaults.empty')}</div>}
          </div>
        </div>
        {p.shown < p.rows.length && (
          <div className="py-4 text-center">
            <button type="button" className={UI.btn} onClick={p.onMore}>{t('vaults.more', { n: Math.min(PAGE_SIZE, p.rows.length - p.shown), left: p.rows.length - p.shown })}</button>
          </div>
        )}
        <ActionBar {...p.bar} />
      </>)}
    </PageShell>
  );
}
