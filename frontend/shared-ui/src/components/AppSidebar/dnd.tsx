// Drag and drop for arranging the sidebar, with no library (ported from the NSM app-kit dnd): pointer events on a grip (mouse
// at once, touch after a 300 ms hold), a lifted copy under the pointer, drop zones found under it ([data-dz] that accept the
// item), a 2 px line where it lands. A zone's items are its [data-dz-item] children whose nearest zone is that zone; `index`
// counts them (the dragged item left out). Keyboard and the up/down buttons do not go through here (nav-moves.ts stepArr).
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as RKeyboardEvent, ReactNode, PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { GripIcon } from './icons';

export interface DragItem { kind: 'row' | 'group' | 'pin'; id: string; label: string }
export interface Over { zone: string; index: number; line: { x: number; y: number; w: number; h: number } }
export interface DragState { item: DragItem; x: number; y: number; over: Over | null }

const Ctx = createContext<{ drag: DragState | null; start: (e: RPointerEvent<HTMLElement>, item: DragItem) => void }>({ drag: null, start: () => {} });
export const useDnd = () => useContext(Ctx);

const accepts = (el: Element, kind: string) => (el.getAttribute('data-dz-accept') || '').split(' ').includes(kind);

/** the zone under (x, y) that takes this item, and the slot in it (a zone with data-dz-axis="x" is a row: slots by x) */
export function hit(x: number, y: number, item: DragItem): Over | null {
  let el: Element | null = document.elementFromPoint(x, y);
  let zone: HTMLElement | null = null;
  while (el) {
    const z: HTMLElement | null = el.closest<HTMLElement>('[data-dz]');
    if (!z) return null;
    if (accepts(z, item.kind)) { zone = z; break; }
    el = z.parentElement;
  }
  if (!zone) return null;
  const horizontal = zone.getAttribute('data-dz-axis') === 'x';
  const items = [...zone.querySelectorAll<HTMLElement>('[data-dz-item]')]
    .filter((n) => n.closest('[data-dz]') === zone && n.getAttribute('data-dz-item') !== item.id);
  const zr = zone.getBoundingClientRect();
  let index = items.length;
  for (let i = 0; i < items.length; i++) {
    const r = items[i].getBoundingClientRect();
    if (horizontal ? x < r.left + r.width / 2 : y < r.top + r.height / 2) { index = i; break; }
  }
  const at = items[index], before = items[index - 1];
  if (horizontal) {   // a row of shortcuts: the line is vertical, at the slot's left edge
    const xx = at ? at.getBoundingClientRect().left - 1 : before ? before.getBoundingClientRect().right + 1 : zr.left + 8;
    return { zone: zone.getAttribute('data-dz')!, index, line: { x: xx - 1, y: zr.top + 4, w: 2, h: zr.height - 8 } };
  }
  const yy = at ? at.getBoundingClientRect().top - 1 : before ? before.getBoundingClientRect().bottom + 1 : zr.top + 8;
  return { zone: zone.getAttribute('data-dz')!, index, line: { x: zr.left + 8, y: yy - 1, w: zr.width - 16, h: 2 } };
}

export function DndProvider({ onDrop, onDropOutside, children }: {
  onDrop: (item: DragItem, zone: string, index: number) => void; onDropOutside?: (item: DragItem) => void; children: ReactNode;
}) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const live = useRef<DragState | null>(null);
  const cbs = useRef({ onDrop, onDropOutside });
  cbs.current = { onDrop, onDropOutside };
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);

  const end = useCallback((drop: boolean) => {
    const d = live.current;
    live.current = null;
    setDrag(null);
    document.body.style.removeProperty('cursor');
    if (!d || !drop) return;
    if (d.over) cbs.current.onDrop(d.item, d.over.zone, d.over.index);
    else cbs.current.onDropOutside?.(d.item);
  }, []);

  const start = useCallback((e: RPointerEvent<HTMLElement>, item: DragItem) => {
    if (e.button !== 0) return;
    const el = e.currentTarget, id = e.pointerId, x0 = e.clientX, y0 = e.clientY;
    const set = (x: number, y: number) => { const s = { item, x, y, over: hit(x, y, item) }; live.current = s; setDrag(s); };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!live.current) {
        // a touch that moves before the hold is a scroll, not a drag
        if (hold.current && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) { clearTimeout(hold.current); hold.current = null; off(); }
        return;
      }
      ev.preventDefault();
      set(ev.clientX, ev.clientY);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (hold.current) { clearTimeout(hold.current); hold.current = null; }
      off(); end(ev.type === 'pointerup');
    };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && live.current) { ev.preventDefault(); off(); end(false); } };
    const off = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      document.removeEventListener('keydown', key, true);
    };
    try { el.setPointerCapture(id); } catch { /* old browsers */ }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    document.addEventListener('keydown', key, true);
    if (e.pointerType === 'touch') hold.current = setTimeout(() => { hold.current = null; navigator.vibrate?.(10); set(x0, y0); document.body.style.cursor = 'grabbing'; }, 300);
    else { e.preventDefault(); set(x0, y0); document.body.style.cursor = 'grabbing'; }
  }, [end]);

  useEffect(() => () => { if (hold.current) clearTimeout(hold.current); }, []);

  return (
    <Ctx.Provider value={{ drag, start }}>
      {children}
      {drag && typeof document !== 'undefined' && createPortal(
        <div className="sb-dnd-layer" aria-hidden="true" data-dnd-layer>
          {drag.over && <div className="sb-dnd-line" style={{ left: drag.over.line.x, top: drag.over.line.y, width: drag.over.line.w, height: drag.over.line.h }} data-dnd-line />}
          <div className="sb-dnd-ghost" style={{ left: drag.x + 12, top: drag.y - 18 }} data-dnd-ghost><GripIcon />{drag.item.label}</div>
        </div>,
        document.body,
      )}
    </Ctx.Provider>
  );
}

/** the drag handle: only it starts a drag. Space / Enter / arrows are the caller's (onKeyDown). */
export function Grip({ item, label, onKeyDown, picked }: {
  item: DragItem; label: string; onKeyDown?: (e: RKeyboardEvent<HTMLButtonElement>) => void; picked?: boolean;
}) {
  const { start } = useDnd();
  return (
    <button type="button" className="sb-grip" data-grip={item.id} data-picked={picked || undefined} aria-label={label} aria-pressed={picked || undefined}
      onPointerDown={(e) => start(e, item)} onKeyDown={onKeyDown}>
      <GripIcon />
    </button>
  );
}

/** a zone's look while a drag it takes is on: `on` (dashed), `over` (the pointer is in it); set as an attribute for sidebar.css */
export function zoneState(drag: DragState | null, zone: string, kinds: string[]): { 'data-dz-state'?: 'on' | 'over' } {
  if (!drag || !kinds.includes(drag.item.kind)) return {};
  return { 'data-dz-state': drag.over?.zone === zone ? 'over' : 'on' };
}
