import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import type { TierFade, TierSearch } from '../../api/tiers';
import { FADE_LABELS, SEARCH_LABELS, fromText, parseFrom, type Row } from './editorModel';
import { FADE_OPTIONS, SEARCH_OPTIONS } from './tiersModel';

/** The grid both the column heads and every row use. */
export const COLS = 'grid-cols-[20px_20px_minmax(120px,1.4fr)_minmax(110px,1.1fr)_96px_96px_minmax(140px,2fr)_88px_72px_72px_28px]';

export interface RowHandlers {
  onLabel: (label: string) => void;
  onKey: (key: string) => void;
  onColor: (color: string) => void;
  onSearch: (search: TierSearch) => void;
  onFade: (fade: TierFade) => void;
  onFrom: (from: string[]) => void;
  onAgentsOnly: (agentsOnly: boolean) => void;
  onShared: (shared: boolean) => void;
  onEnabled: (enabled: boolean) => void;
  onDelete: () => void;
  onNudge: (by: -1 | 1) => void;
  drag: { start: () => void; over: (event: DragEvent) => void; drop: () => void; end: () => void; target: boolean };
  invalid: 'label' | 'key' | 'dup' | null;
}

/** One tier of the editor (Paper T3): handle, colour, name, key, search, fade, auto-fill, agents only, shared with paired oracles, ON switch. Off rows are dimmed. */
export function TierEditorRow({ row, handlers: h }: { row: Row; handlers: RowHandlers }) {
  const t = useT();
  const { tier } = row;
  // The "from" box keeps what is typed (a trailing comma is not a rule yet); the list is parsed on every change.
  const [fromDraft, setFromDraft] = useState(fromText(tier.from));
  const dim = tier.enabled ? '' : 'opacity-45';
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowUp') { event.preventDefault(); h.onNudge(-1); }
    if (event.key === 'ArrowDown') { event.preventDefault(); h.onNudge(1); }
  };
  const bad = (field: 'label' | 'key') => (h.invalid === field || (field === 'key' && h.invalid === 'dup') ? '!border-red-400' : '');
  return (
    <li
      draggable onDragStart={h.drag.start} onDragOver={h.drag.over} onDrop={h.drag.drop} onDragEnd={h.drag.end}
      className={`grid ${COLS} items-center gap-x-3 rounded-xl border bg-bg-card px-3.5 py-2.5 ${
        h.drag.target ? 'border-accent' : row.saved ? 'border-border' : 'border-accent/60'}`}
    >
      <button type="button" aria-label={t('tiers.editor.reorder', { tier: tier.label || tier.key })} onKeyDown={handleKey}
        className="cursor-grab text-text-muted hover:text-text-primary active:cursor-grabbing">⋮⋮</button>
      <label className="relative size-5 cursor-pointer">
        <span className="block size-5 rounded-full border border-white/20" style={{ background: tier.color }} />
        <input type="color" value={tier.color} onChange={(event) => h.onColor(event.currentTarget.value.toUpperCase())} aria-label={t('tiers.editor.color')}
          className="absolute inset-0 size-5 cursor-pointer opacity-0" />
      </label>
      <input className={`${UI.input} ${dim} ${bad('label')}`} value={tier.label} aria-label={t('tiers.editor.name')} aria-invalid={h.invalid === 'label'}
        placeholder={t('tiers.editor.namePlaceholder')} onChange={(event) => h.onLabel(event.currentTarget.value)} />
      <input className={`${UI.input} font-mono ${dim} ${bad('key')} ${row.saved ? 'cursor-not-allowed !text-text-muted' : ''}`} value={tier.key} readOnly={row.saved}
        aria-label={t('tiers.editor.key')} title={row.saved ? t('tiers.editor.keyLocked') : undefined} aria-invalid={h.invalid === 'key' || h.invalid === 'dup'}
        onChange={(event) => h.onKey(event.currentTarget.value.toLowerCase())} />
      <select className={`${UI.select} cursor-pointer ${dim}`} value={tier.search} aria-label={t('tiers.editor.search')} onChange={(event) => h.onSearch(event.currentTarget.value as TierSearch)}>
        {SEARCH_OPTIONS.map((value) => <option key={value} value={value}>{SEARCH_LABELS[value]}</option>)}
      </select>
      <select className={`${UI.select} cursor-pointer ${dim}`} value={tier.fade} aria-label={t('tiers.editor.fade')} onChange={(event) => h.onFade(event.currentTarget.value as TierFade)}>
        {FADE_OPTIONS.map((value) => <option key={value} value={value}>{FADE_LABELS[value]}</option>)}
      </select>
      <input className={`${UI.input} font-mono text-xs ${dim}`} value={fromDraft} aria-label={t('tiers.editor.from')} placeholder={t('tiers.editor.fromPlaceholder')}
        onChange={(event) => { setFromDraft(event.currentTarget.value); h.onFrom(parseFrom(event.currentTarget.value)); }} />
      <span className="flex justify-center">
        <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer ${dim}`} checked={tier.agents_only === true} aria-label={t('tiers.editor.agentsOnly', { tier: tier.label || tier.key })}
          onChange={(event) => h.onAgentsOnly(event.currentTarget.checked)} />
      </span>
      <span className="flex justify-center">
        <input type="checkbox" role="switch" className={`${UI.toggle} ${tier.locked ? 'cursor-not-allowed opacity-30' : 'cursor-pointer'} ${dim}`} checked={tier.shared === true} disabled={tier.locked}
          aria-label={t('tiers.editor.shared', { tier: tier.label || tier.key })} title={t('tiers.editor.sharedHint')}
          onChange={(event) => h.onShared(event.currentTarget.checked)} />
      </span>
      <span className="flex items-center justify-end gap-2.5">
        {!row.saved && <span className="font-mono text-[10px] text-accent">{t('tiers.editor.new')}</span>}
        <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={tier.enabled} aria-label={t('tiers.editor.on', { tier: tier.label || tier.key })}
          onChange={(event) => h.onEnabled(event.currentTarget.checked)} />
      </span>
      <button type="button" aria-label={t('tiers.editor.delete', { tier: tier.label || tier.key })} onClick={h.onDelete}
        className="cursor-pointer text-text-muted hover:text-red-300">✕</button>
    </li>
  );
}
