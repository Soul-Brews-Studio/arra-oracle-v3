// The top-bar shortcuts ("ทางลัด", ported from the NSM app-kit NavBar): pages the person pinned, as icon links beside the theme
// button. In arrange mode the area is a drop zone: drag a sidebar row onto it to pin, grip to reorder along x, × to unpin.
// What does not fit goes into a "+N" menu (fitPins, measured with a ResizeObserver on the page width).
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../../i18n';
import { Grip, useDnd, zoneState } from './dnd';
import { SectionIcon } from './icons';
import { PINS, activePin, fitPins, knownPins, pinsOf, unpin, withPins, type PinRef } from './nav-pins';
import { setNavLayout, useNavState } from './nav-store';
import { useNavNodes } from './use-nav-nodes';

const MORE_W = 48;
/** px one pin takes: icon + page name (cut at 8rem) + gap; in arrange mode plus the grip and the × */
const PIN_W = 132, PIN_W_EDIT = 180, LABEL_W = 96;

const roomNow = () => (typeof window === 'undefined' ? 480 : Math.min(480, Math.floor(window.innerWidth * 0.4)));

export function SidebarPins() {
  const t = useT();
  const nodes = useNavNodes();
  const { layout, editing } = useNavState();
  const { drag } = useDnd();
  const { pathname, search } = useLocation();
  const [room, setRoom] = useState(roomNow);
  const [menu, setMenu] = useState(false);
  const known = useMemo(() => knownPins(nodes), [nodes]);
  const pins = pinsOf(layout, known);
  const on = activePin(pins, pathname, search);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setRoom(roomNow()));
    ro.observe(document.documentElement);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!(e.target as Element | null)?.closest?.('[data-pins-more]')) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [menu]);
  useEffect(() => setMenu(false), [pathname, search]);

  if (!editing && pins.length === 0) return null;      // nothing pinned: no area outside arrange mode

  const save = (next: PinRef[]) => setNavLayout(withPins(layout, next, known));
  const per = editing ? PIN_W_EDIT : PIN_W;
  const n = fitPins(room - (editing ? LABEL_W : 0), pins.map(() => per), MORE_W);
  const shown = pins.slice(0, n), rest = pins.slice(n);
  const over = !!drag && drag.item.kind !== 'pin' && drag.over?.zone === PINS;
  const icon = (p: PinRef) => <SectionIcon sectionKey={p.icon ?? ''} label={p.label} />;
  // two pages of one section share its icon, so the name is drawn too (Nat 2026-12-20: two identical icons)
  const face = (p: PinRef) => <>{icon(p)}<span className="sb-pinname">{p.label}</span></>;

  return (
    <div className="sb-pins" data-sb data-pins data-dz={PINS} data-dz-accept="row pin" data-dz-axis="x" role="list" aria-label={t('pins.label')}
      {...zoneState(drag, PINS, ['row', 'pin'])}>
      {editing && <span className="sb-pins-label" data-over={over || undefined}>{over ? t('pins.drop') : t('pins.label')}</span>}
      {editing && pins.length === 0 && <span className="sb-pins-empty">{t('pins.empty')}</span>}
      {shown.map((p) => (
        <span key={p.href} role="listitem" className="sb-pin" data-dz-item={`pin:${p.href}`} data-lifted={drag?.item.id === `pin:${p.href}` || undefined}>
          {editing && <Grip item={{ kind: 'pin', id: `pin:${p.href}`, label: p.label }} label={t('pins.move', { name: p.label })} />}
          {editing
            ? <span className="sb-pinlink" title={p.label} aria-label={p.label}>{face(p)}</span>
            : <Link to={p.href} className="sb-pinlink" title={p.label} aria-label={p.label} aria-current={on === p.href ? 'page' : undefined}>{face(p)}</Link>}
          {editing && <button type="button" className="sb-arrow" aria-label={t('pins.unpin', { name: p.label })} title={t('pins.unpin', { name: p.label })} onClick={() => save(unpin(pins, p.href))}>×</button>}
        </span>
      ))}
      {rest.length > 0 && (
        <span className="sb-pinmore" data-pins-more>
          <button type="button" className="sb-pinlink sb-pinmore-btn" aria-haspopup="menu" aria-expanded={menu} aria-label={t('pins.more', { n: rest.length })} title={t('pins.more', { n: rest.length })} onClick={() => setMenu(!menu)}>
            +{rest.length}
          </button>
          {menu && (
            <div className="sb-pinmenu" role="menu">
              {rest.map((p) => (
                <span key={p.href} className="sb-pinmenu-row">
                  <Link to={p.href} role="menuitem" className="sb-pinmenu-link" aria-current={on === p.href ? 'page' : undefined}>{icon(p)}<span>{p.label}</span></Link>
                  {editing && <button type="button" className="sb-arrow" aria-label={t('pins.unpin', { name: p.label })} onClick={() => save(unpin(pins, p.href))}>×</button>}
                </span>
              ))}
            </div>
          )}
        </span>
      )}
    </div>
  );
}
