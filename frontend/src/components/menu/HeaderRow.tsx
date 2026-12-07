import { useRef } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { TIER_CHIP } from '../../plugins/catalog';
import { marksOf, queryKeys, type NavRow, type RowMark, type RowSection } from './menu-draft';

/**
 * One tab of the Studio header, as a row (Paper "09 /menu · Studio header as rows"): drag handle, shown checkbox,
 * position, label (edit in place), path with its extra paths, section picker, the chip of the plugin that gives it
 * (core blue, standard purple, extra green), the query chip ({ } none, {1} one key the URL must have), marks, reset.
 * Fixed-width slots so every row lines up.
 */
export const MARK_CHIP: Record<RowMark, string> = {
  edited: 'border-[#FBBF24]/40 bg-[#FBBF24]/10 text-[#FCD34D]',
  hidden: 'border-[#FBBF24]/40 bg-[#FBBF24]/10 text-[#FCD34D]',
  new: 'border-[#64B5F6]/50 bg-[#64B5F6]/10 text-[#90CAF9]',
  off: 'border-border text-text-muted',
  custom: 'border-[#14B8A6]/40 bg-[#14B8A6]/10 text-[#5EEAD4]',
};
export const CHECK = 'h-4 w-4 shrink-0 cursor-pointer accent-[#3B82F6]';
export const QUERY_CHIP = 'rounded border border-[#14B8A6]/30 bg-[#14B8A6]/10 py-0.5 text-center font-mono text-[11px] text-[#5EEAD4]';
export const GHOST = 'w-7 shrink-0 text-left text-xs text-text-secondary hover:text-accent focus-visible:outline-2 focus-visible:outline-accent';

interface Props {
  row: NavRow;
  index: number;
  sectionKey: string;
  sections: RowSection[];
  onPatch: (patch: Partial<NavRow>) => void;
  onMove: (toKey: string) => void;
  onRemove: () => void;
}

export function HeaderRow({ row, index, sectionKey, sections, onPatch, onMove, onRemove }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  const labelRef = useRef<HTMLInputElement>(null);
  const marks = marksOf(row, sectionKey);
  const keys = queryKeys(row.path);
  const dim = row.hidden || !row.on;
  const canReset = row.manifest && (row.label !== row.manifest.label || sectionKey !== row.manifest.section);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-row={row.id}
      className={`ml-7 flex items-center gap-3 rounded-lg border px-3 py-2 text-xs ${isDragging ? 'relative z-10 border-accent/60 bg-[#14141c] shadow-lg' : 'border-border bg-[#101016]'}`}
    >
      <button type="button" {...attributes} {...listeners} aria-label={`Drag ${row.label}`} className="w-5 shrink-0 cursor-grab text-sm leading-[18px] text-text-secondary active:cursor-grabbing">⋮⋮</button>
      <span className="w-4 shrink-0 text-[11px] text-text-secondary">·</span>
      <input type="checkbox" className={CHECK} checked={!row.hidden} onChange={(e) => onPatch({ hidden: !e.target.checked })} aria-label={`Show ${row.label} in the header`} />
      <span className="w-10 shrink-0 font-mono text-text-secondary">#{index + 1}</span>
      <input
        ref={labelRef}
        value={row.label}
        maxLength={40}
        onChange={(e) => onPatch({ label: e.target.value })}
        aria-label={`Label of ${row.path}`}
        className={`w-[148px] shrink-0 rounded border border-transparent bg-transparent px-1 text-[15px] font-medium leading-[18px] hover:border-border focus:border-accent/60 focus:outline-none ${dim ? 'text-text-muted line-through' : 'text-text-primary'}`}
      />
      <span className={`min-w-0 grow truncate font-mono ${dim ? 'text-text-muted line-through' : 'text-text-secondary'}`}>
        {row.path}{row.also?.map((p) => <span key={p} className="text-accent"> + {p}</span>)}
      </span>
      <select value={sectionKey} onChange={(e) => onMove(e.target.value)} aria-label={`Section of ${row.label}`} className="w-24 shrink-0 rounded-md border border-border bg-transparent px-2 py-1 text-[11px] text-text-primary">
        {sections.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      <span className={`w-[92px] shrink-0 truncate rounded py-[3px] text-center text-[11px] ${row.tier ? TIER_CHIP[row.tier] : 'text-text-muted'}`} title={row.plugin ? `from the ${row.plugin} plugin (${row.tier})` : 'your own tab'}>
        {row.plugin ?? 'custom'}
      </span>
      <span className={`w-9 shrink-0 ${QUERY_CHIP}`} title={keys ? `the URL must have ${keys} ?key=value` : 'no ?key=value needed'}>
        {keys ? `{${keys}}` : '{ }'}
      </span>
      <span className="flex w-[104px] shrink-0 flex-wrap gap-1">
        {marks.filter((m) => m !== 'custom').map((m) => <span key={m} className={`rounded border px-1.5 text-[11px] leading-4 ${MARK_CHIP[m]}`}>{m === 'off' ? 'plugin off' : m}</span>)}
      </span>
      <button type="button" className={GHOST} onClick={() => labelRef.current?.focus()}>edit</button>
      <span className="w-[34px] shrink-0">
        {canReset && <button type="button" className="text-xs text-text-secondary hover:text-accent" onClick={() => { onPatch({ label: row.manifest!.label }); if (sectionKey !== row.manifest!.section) onMove(row.manifest!.section); }}>reset</button>}
      </span>
      <span className="w-3 shrink-0">
        {!row.plugin && <button type="button" aria-label={`Remove ${row.label}`} className="text-xs text-text-secondary hover:text-red-400" onClick={onRemove}>✕</button>}
      </span>
    </li>
  );
}
