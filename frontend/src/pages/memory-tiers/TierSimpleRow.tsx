import type { DragEvent, KeyboardEvent } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import type { Tier } from '../../api/tiers';
import { summaryLine } from './tierSummary';

export interface SimpleRowProps {
  tier: Tier;
  count?: number;
  onEdit: () => void;
  onEnabled: (enabled: boolean) => void;
  onNudge: (by: -1 | 1) => void;
  drag: { start: () => void; over: (event: DragEvent) => void; drop: () => void; end: () => void; target: boolean };
}

/** One tier of the list: grip, colour dot, name with one plain line under it, note count, Edit, on/off. Zebra comes from the parent. */
export function TierSimpleRow({ tier, count, onEdit, onEnabled, onNudge, drag }: SimpleRowProps) {
  const t = useT();
  const name = tier.label || tier.key;
  const dim = tier.enabled ? '' : 'opacity-50';
  const key = (event: KeyboardEvent) => {
    if (event.key === 'ArrowUp') { event.preventDefault(); onNudge(-1); }
    if (event.key === 'ArrowDown') { event.preventDefault(); onNudge(1); }
  };
  return (
    <li draggable={tier.enabled} onDragStart={drag.start} onDragOver={drag.over} onDrop={drag.drop} onDragEnd={drag.end}
      className={`flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 odd:bg-bg-card even:bg-bg-secondary ${drag.target ? 'outline outline-1 outline-accent' : ''}`}>
      {tier.enabled
        ? <button type="button" aria-label={t('tiers.editor.reorder', { tier: name })} onKeyDown={key} className="cursor-grab text-text-muted hover:text-text-primary active:cursor-grabbing">⋮⋮</button>
        : <span aria-hidden="true" className="w-4" />}
      <span aria-hidden="true" className={`size-3.5 shrink-0 rounded-full border border-border ${dim}`} style={{ background: tier.color }} />
      <span className={`min-w-0 flex-1 ${dim}`}>
        <span className="flex items-center gap-2">
          <span className="truncate text-base font-semibold text-text-primary">{name}</span>
          {tier.tool?.verb && <code className="shrink-0 rounded border border-border px-1.5 text-xs text-text-secondary">oracle_{tier.tool.verb}</code>}
        </span>
        <span className="block truncate text-sm text-text-secondary">{summaryLine(tier, t)}</span>
      </span>
      <span className={`font-mono text-sm text-text-secondary ${dim}`}>{count ?? 0}</span>
      <button type="button" className={`${UI.btn} cursor-pointer`} onClick={onEdit} aria-label={t('tiers.simple.editTier', { tier: name })}>{t('tiers.simple.edit')}</button>
      <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={tier.enabled} aria-label={t('tiers.editor.on', { tier: name })}
        onChange={(event) => onEnabled(event.currentTarget.checked)} />
    </li>
  );
}
