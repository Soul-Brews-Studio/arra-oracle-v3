import { useState, type DragEvent } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import type { Field } from '../../api/content-types';
import { KINDS, type FieldRow } from './model';

/** The grid the head, the editable rows and the locked rows share. */
export const COLS = 'grid-cols-[20px_minmax(130px,1.3fr)_minmax(200px,2fr)_72px_72px_minmax(110px,1fr)_28px]';

export interface FieldHandlers {
  onName: (name: string) => void;
  onField: (patch: Partial<Field>) => void;
  onDelete: () => void;
  drag: { start: () => void; over: (event: DragEvent) => void; drop: () => void; end: () => void; target: boolean };
}

const parseIndex = (text: string) => text.split(',').map((part) => part.trim()).filter(Boolean);

/** One own field: grip, mono name, kind select (+ its target), required and many switches, index text, remove. */
export function FieldEditRow({ row, handlers: h }: { row: FieldRow; handlers: FieldHandlers }) {
  const t = useT();
  const { field } = row;
  const [indexDraft, setIndexDraft] = useState((field.index ?? []).join(', '));
  const kinds: string[] = KINDS.includes(field.kind as never) ? [...KINDS] : [...KINDS, field.kind];
  const label = row.name || t('ctypes.editor.newField');
  return (
    <li draggable onDragStart={h.drag.start} onDragOver={h.drag.over} onDrop={h.drag.drop} onDragEnd={h.drag.end}
      className={`grid ${COLS} items-center gap-x-3 border-t border-border px-4 py-2 ${h.drag.target ? 'bg-accent/10' : ''}`}>
      <span aria-hidden="true" className="cursor-grab text-text-muted active:cursor-grabbing">⋮⋮</span>
      {row.saved
        ? <span className="font-mono text-sm text-text-primary">{row.name}</span>
        : <input className={`${UI.input} font-mono`} value={row.name} aria-label={t('ctypes.editor.name')} placeholder="field_name" onChange={(event) => h.onName(event.currentTarget.value)} />}
      <span className="flex items-center gap-2">
        <select className={`${UI.select} cursor-pointer`} value={field.kind} aria-label={t('ctypes.editor.kind', { field: label })} onChange={(event) => h.onField({ kind: event.currentTarget.value, to: undefined, vocabulary: undefined })}>
          {kinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
        </select>
        {field.kind === 'ref' && <input className={`${UI.input} font-mono text-xs`} value={field.to ?? ''} aria-label={t('ctypes.editor.to', { field: label })} placeholder="person" onChange={(event) => h.onField({ to: event.currentTarget.value })} />}
        {field.kind === 'term' && <input className={`${UI.input} font-mono text-xs`} value={field.vocabulary ?? ''} aria-label={t('ctypes.editor.vocabulary', { field: label })} placeholder="status" onChange={(event) => h.onField({ vocabulary: event.currentTarget.value })} />}
      </span>
      <span className="flex justify-center">
        <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={field.required === true} aria-label={t('ctypes.editor.required', { field: label })} onChange={(event) => h.onField({ required: event.currentTarget.checked })} />
      </span>
      <span className="flex justify-center">
        <input type="checkbox" role="switch" className={`${UI.toggle} cursor-pointer`} checked={field.many === true} aria-label={t('ctypes.editor.many', { field: label })} onChange={(event) => h.onField({ many: event.currentTarget.checked })} />
      </span>
      <input className={`${UI.input} font-mono text-xs`} value={indexDraft} aria-label={t('ctypes.editor.index', { field: label })} placeholder="—"
        onChange={(event) => { setIndexDraft(event.currentTarget.value); h.onField({ index: parseIndex(event.currentTarget.value) }); }} />
      <button type="button" aria-label={t('ctypes.editor.remove', { field: label })} onClick={h.onDelete} className="cursor-pointer text-text-muted hover:text-red-300">✕</button>
    </li>
  );
}
