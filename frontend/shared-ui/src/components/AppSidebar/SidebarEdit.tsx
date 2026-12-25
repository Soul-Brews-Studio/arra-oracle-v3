// The sidebar in edit mode (ported from the NSM app-kit SidebarEdit): every group and row has a grip (drag) and up/down
// buttons, groups are drawn open, a hidden zone at the bottom takes anything dragged there, Reset restores the server order,
// Done leaves. Keyboard on a grip: Space / Enter picks up, arrows move, Space / Enter drops, Esc puts it back.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '../../i18n';
import { Grip, useDnd, zoneState, type DragItem } from './dnd';
import { DownIcon, EyeIcon, HideIcon, PinIcon, UpIcon } from './icons';
import { GROUPS, HIDDEN, arrangeAll, rowId, toArr, type NavLayout } from './nav-layout';
import { hide, moveDown, moveUp, show, stepArr } from './nav-moves';
import { knownPins, pinsOf, togglePin } from './nav-pins';
import type { SidebarNode } from './nodes';

interface Props {
  /** The server menu (not arranged). */
  nodes: SidebarNode[];
  layout: NavLayout | null;
  onChange: (layout: NavLayout | null) => void;
}

export function SidebarEdit({ nodes, layout, onChange }: Props) {
  const t = useT();
  const { drag } = useDnd();
  const [picked, setPicked] = useState<{ id: string; before: NavLayout | null } | null>(null);
  const [say, setSay] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const { nodes: shown, hidden } = arrangeAll(nodes, layout);
  const groupKeys = new Set(nodes.map((n) => n.key));
  const labels = new Map<string, string>();
  for (const g of nodes) { labels.set(g.key, g.label); for (const r of g.children ?? []) labels.set(rowId(r), r.label); }
  const nameOf = (id: string) => labels.get(id) ?? id;
  const itemOf = (id: string): DragItem => ({ kind: groupKeys.has(id) ? 'group' : 'row', id, label: nameOf(id) });
  const arr = toArr(nodes, layout);
  const canMove = (id: string, dir: -1 | 1) => stepArr(arr, id, dir) !== arr;
  const layoutAfter = (id: string, dir: -1 | 1) => (dir < 0 ? moveUp : moveDown)(nodes, layout, id);

  // keep the keyboard on the grip that moved (a row that changes list is drawn anew)
  useEffect(() => { if (picked) box.current?.querySelector<HTMLElement>(`[data-grip="${CSS.escape(picked.id)}"]`)?.focus(); }, [layout, picked]);

  const keys = (id: string) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (picked?.id === id) { setPicked(null); setSay(t('sidebar.dropped', { name: nameOf(id) })); }
      else { setPicked({ id, before: layout }); setSay(t('sidebar.picked', { name: nameOf(id) })); }
    } else if (picked?.id === id && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      onChange(layoutAfter(id, e.key === 'ArrowUp' ? -1 : 1));
    } else if (picked?.id === id && e.key === 'Escape') {
      e.preventDefault();
      onChange(picked.before); setPicked(null); setSay(t('sidebar.cancelled', { name: nameOf(id) }));
    }
  };
  const known = knownPins(nodes);
  const pinned = new Set(pinsOf(layout, known).map((p) => p.href));
  const pinBtn = (id: string) => (   // the keyboard way to the top-bar shortcuts: a drag has no key
    <button type="button" className="sb-arrow" data-pin-btn={id} aria-pressed={pinned.has(id)} onClick={() => onChange(togglePin(layout, known, id))}
      aria-label={t(pinned.has(id) ? 'pins.unpin' : 'pins.pin', { name: nameOf(id) })} title={t(pinned.has(id) ? 'pins.unpin' : 'pins.pin', { name: nameOf(id) })}><PinIcon /></button>
  );
  const arrows = (id: string, isRow = false) => (
    <span className="sb-arrows">
      {isRow && pinBtn(id)}
      <button type="button" className="sb-arrow" disabled={!canMove(id, -1)} onClick={() => onChange(layoutAfter(id, -1))} aria-label={t('sidebar.moveUp', { name: nameOf(id) })}><UpIcon /></button>
      <button type="button" className="sb-arrow" disabled={!canMove(id, 1)} onClick={() => onChange(layoutAfter(id, 1))} aria-label={t('sidebar.moveDown', { name: nameOf(id) })}><DownIcon /></button>
      <button type="button" className="sb-arrow" onClick={() => onChange(hide(nodes, layout, id))} aria-label={t('sidebar.hide', { name: nameOf(id) })} title={t('sidebar.hide', { name: nameOf(id) })}><HideIcon /></button>
    </span>
  );
  const row = (r: SidebarNode) => {
    const id = rowId(r);
    return (
      <div key={id} className="sb-erow" data-dz-item={id} data-lifted={drag?.item.id === id || undefined} data-picked={picked?.id === id || undefined}>
        <Grip item={itemOf(id)} label={t('sidebar.drag', { name: r.label })} onKeyDown={keys(id)} picked={picked?.id === id} />
        <span className="sb-label">{r.label}</span>
        {arrows(id, true)}
      </div>
    );
  };
  const empty = <div className="sb-edrop">{t('sidebar.dropHere')}</div>;

  return (
    <div ref={box} className="sb-edit" data-sb-edit>
      <p className="sb-sr" aria-live="assertive">{say}</p>
      <div className="sb-ezone" data-dz={GROUPS} data-dz-accept="group" data-dz-axis="y" {...zoneState(drag, GROUPS, ['group'])}>
        {shown.map((g) => (
          <div key={g.key} className="sb-egroup" data-dz-item={g.key} data-lifted={drag?.item.id === g.key || undefined}>
            <div className="sb-erow sb-ehead" data-picked={picked?.id === g.key || undefined}>
              <Grip item={itemOf(g.key)} label={t('sidebar.dragGroup', { name: g.label })} onKeyDown={keys(g.key)} picked={picked?.id === g.key} />
              <span className="sb-label">{g.label}</span>
              {arrows(g.key)}
            </div>
            <div className="sb-ezone sb-esub" data-dz={g.key} data-dz-accept="row" data-dz-axis="y" {...zoneState(drag, g.key, ['row'])}>
              {(g.children ?? []).map(row)}
              {!g.children?.length && empty}
            </div>
          </div>
        ))}
      </div>
      <div className="sb-ezone sb-ehidden" data-dz={HIDDEN} data-dz-accept="row group" data-dz-axis="y" data-sb-hidden {...zoneState(drag, HIDDEN, ['row', 'group'])}>
        <div className="sb-etitle">{t('sidebar.hiddenZone')}</div>
        {hidden.map((n) => {
          const id = groupKeys.has(n.key) ? n.key : rowId(n);
          return (
            <div key={id} className="sb-erow sb-emuted" data-dz-item={id} data-lifted={drag?.item.id === id || undefined}>
              <Grip item={itemOf(id)} label={t('sidebar.drag', { name: n.label })} />
              <span className="sb-label">{groupKeys.has(id) ? t('sidebar.hiddenGroup', { name: n.label }) : n.label}</span>
              <button type="button" className="btn btn-ghost btn-sm" aria-label={t('sidebar.showAgain', { name: n.label })} onClick={() => onChange(show(nodes, layout, id))}>
                <EyeIcon />{t('sidebar.show')}
              </button>
            </div>
          );
        })}
        {hidden.length === 0 && empty}
      </div>
    </div>
  );
}
