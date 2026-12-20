import type { ReactNode } from 'react';
import { useT } from '@ui-oracle/shared-ui';
import type { Row } from './editorModel';

interface ListProps { rows: Row[]; showOff: boolean; onToggleOff: () => void; renderRow: (row: Row) => ReactNode }

/** The tiers that are on as one bordered block, then one dashed line for the ones that are off, with Show to open them. */
export function TierList({ rows, showOff, onToggleOff, renderRow }: ListProps) {
  const t = useT();
  const off = rows.filter((row) => !row.tier.enabled);
  return (
    <>
      <ul className="overflow-hidden rounded-xl border border-border">{rows.filter((row) => row.tier.enabled).map(renderRow)}</ul>
      {off.length > 0 && (
        <div className="mt-3 rounded-xl border border-dashed border-border px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-sm text-text-secondary">{t('tiers.simple.offLine', { count: off.length, names: off.map((row) => row.tier.label || row.tier.key).join(' · ') })}</p>
            <button type="button" className="cursor-pointer text-sm text-accent hover:underline" aria-expanded={showOff} onClick={onToggleOff}>{showOff ? t('tiers.simple.hide') : t('tiers.simple.show')}</button>
          </div>
          {showOff && <ul className="mt-3 overflow-hidden rounded-xl border border-border">{off.map(renderRow)}</ul>}
        </div>
      )}
    </>
  );
}
