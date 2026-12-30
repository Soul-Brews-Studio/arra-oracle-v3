import { useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { UI, askText } from '@ui-oracle/shared-ui';
import { GHOST, HeaderRow } from './HeaderRow';
import { NAV_LIMITS, SECTION_ID, customRow, type NavRow, type RowSection } from './menu-draft';

/**
 * One section of the Studio header (Paper "09 /menu · Studio header as rows"): its row (drag to reorder sections,
 * caret to fold, checkbox to show or hide all its tabs, label in place, key and tab count), then its tabs as rows,
 * then "+ Add tab". The tab list is a drop target too, so a tab can be dragged into a section that is empty.
 */
interface Props {
  section: RowSection;
  index: number;
  sections: RowSection[];
  onChange: (next: RowSection) => void;
  onPatchRow: (id: string, patch: Partial<NavRow>) => void;
  onMoveRow: (id: string, toKey: string) => void;
  onRemove: () => void;
}

export function SectionBlock({ section, index, sections, onChange, onPatchRow, onMoveRow, onRemove }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `${SECTION_ID}${section.key}` });
  const { setNodeRef: dropRef, isOver } = useDroppable({ id: `drop:${section.key}` });
  const [open, setOpen] = useState(index < 3 || section.rows.some((r) => r.marks.includes('new')));
  const labelRef = useRef<HTMLInputElement>(null);
  const shown = section.rows.filter((r) => !r.hidden).length;
  const allShown = shown === section.rows.length && shown > 0;
  const setAll = (visible: boolean) => onChange({ ...section, rows: section.rows.map((r) => ({ ...r, hidden: !visible })) });
  const hasPluginTabs = section.rows.some((r) => r.plugin);

  async function addTab() {
    const path = await askText({ title: `New tab in ${section.label}: page path`, placeholder: '/traces?type=principle' });
    if (!path) return;
    if (!/^\/(?!\/)\S*$/.test(path)) { await askText({ title: 'A tab path starts with one / and has no spaces', value: path, confirm: 'OK' }); return; }
    const label = await askText({ title: 'Label', value: path.replace(/^\//, '').split(/[/?]/)[0].replace(/^./, (c) => c.toUpperCase()) || 'New tab' });
    if (!label) return;
    onChange({ ...section, rows: [...section.rows, customRow(label.trim().slice(0, NAV_LIMITS.label), path)] });
    setOpen(true);
  }

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`space-y-1.5 ${isDragging ? 'relative z-10 opacity-90' : ''}`}>
      <div className={`flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2.5 lg:flex-nowrap text-xs ${isDragging ? 'border-accent/60 bg-[#16161e] shadow-lg' : 'border-border bg-[#13131A]'}`}>
        <button type="button" {...attributes} {...listeners} aria-label={`Drag section ${section.label}`} className="w-5 shrink-0 cursor-grab text-sm leading-[18px] text-text-secondary active:cursor-grabbing">⋮⋮</button>
        <button type="button" aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${section.label}`} onClick={() => setOpen((o) => !o)} className="w-4 shrink-0 text-left text-[11px] text-text-primary">{open ? '▾' : '▸'}</button>
        <input
          type="checkbox"
          className={UI.checkbox}
          checked={allShown}
          ref={(el) => { if (el) el.indeterminate = shown > 0 && !allShown; }}
          onChange={(e) => setAll(e.target.checked)}
          aria-label={`Show all tabs of ${section.label}`}
        />
        <span className="w-10 shrink-0 font-mono text-text-secondary">#{index + 1}</span>
        <input
          ref={labelRef}
          value={section.label}
          maxLength={40}
          onChange={(e) => onChange({ ...section, label: e.target.value })}
          aria-label={`Label of section ${section.key}`}
          className="w-[176px] min-w-0 shrink rounded border border-transparent bg-transparent px-1 text-base font-bold leading-5 text-text-primary hover:border-border focus:border-accent/60 focus:outline-none"
        />
        <span className="min-w-0 grow truncate font-mono text-text-secondary max-lg:order-last max-lg:basis-full">{section.key} · {section.rows.length} tab{section.rows.length === 1 ? '' : 's'}{shown < section.rows.length ? ` (${shown} shown)` : ''}</span>
        <button type="button" className={GHOST} onClick={() => labelRef.current?.focus()}>edit</button>
        <span className="w-[34px] shrink-0" />
        <span className="w-3 shrink-0">
          <button type="button" aria-label={`Remove section ${section.label}`} title={hasPluginTabs ? 'its plugin tabs go back to their own sections' : 'remove'} className="text-xs text-text-secondary hover:text-red-400" onClick={onRemove}>✕</button>
        </span>
      </div>
      {open && (
        <SortableContext items={section.rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
          <ul ref={dropRef} className={`min-h-2 space-y-1.5 rounded-lg ${isOver ? 'outline outline-1 outline-accent/50' : ''}`}>
            {section.rows.map((row, ri) => (
              <HeaderRow
                key={row.id}
                row={row}
                index={ri}
                sectionKey={section.key}
                sections={sections}
                onPatch={(patch) => onPatchRow(row.id, patch)}
                onMove={(toKey) => onMoveRow(row.id, toKey)}
                onRemove={() => onChange({ ...section, rows: section.rows.filter((r) => r.id !== row.id) })}
              />
            ))}
            <li className="ml-7">
              <button
                type="button"
                disabled={section.rows.length >= NAV_LIMITS.tabs}
                onClick={() => void addTab()}
                className="w-full rounded-lg border border-dashed border-border px-3 py-2 text-left text-[13px] text-text-secondary hover:border-accent/50 hover:text-accent disabled:opacity-40"
              >
                <span className="ml-[72px]">+ Add tab to {section.label}</span>
              </button>
            </li>
          </ul>
        </SortableContext>
      )}
    </li>
  );
}
