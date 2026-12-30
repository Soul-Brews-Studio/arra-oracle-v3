import { rowId, type NavLayout, type PinEntry } from './nav-layout';
import type { SidebarNode } from './nodes';

/**
 * The top-bar shortcuts ("ทางลัด", ported from the NSM app-kit navlayout): pages the person pinned, saved in the same
 * layout as `pinned` (a bare href when the sidebar knows the page, else {href, label, icon}). Pure, no React.
 */
export const PINS = '#pins';

export interface PinRef { href: string; label: string; icon?: string | null }

/** Looks a page up by href: a sidebar row, or null. `icon` is the key of the section it sits in (the icon the rail draws). */
export type KnownPin = (href: string) => PinRef | null;

export function knownPins(nodes: SidebarNode[]): KnownPin {
  const map = new Map<string, PinRef>();
  for (const g of nodes) for (const r of g.children ?? []) if (!map.has(rowId(r))) map.set(rowId(r), { href: rowId(r), label: r.label, icon: g.key });
  return (href) => map.get(href) ?? null;
}

const hrefOf = (p: PinEntry): string => (typeof p === 'string' ? p : p.href);

/** The pins to draw, in order. A bare href is drawn only when the sidebar knows it; duplicates drop. No layout / no `pinned` = none. */
export function pinsOf(layout: NavLayout | null | undefined, known: KnownPin): PinRef[] {
  const seen = new Set<string>();
  const out: PinRef[] = [];
  for (const p of layout?.pinned ?? []) {
    const href = hrefOf(p);
    if (!href || seen.has(href)) continue;
    const k = known(href);
    const label = (typeof p !== 'string' && p.label) || k?.label;
    if (!label) continue;
    seen.add(href);
    out.push({ href, label, icon: (typeof p !== 'string' && p.icon) || k?.icon || null });
  }
  return out;
}

/** The pin list with `pin` at `index` (counted without it; moved there when already pinned). */
export function pinAt(pins: PinRef[], pin: PinRef, index: number): PinRef[] {
  const rest = pins.filter((p) => p.href !== pin.href);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, pin);
  return rest;
}

export const unpin = (pins: PinRef[], href: string): PinRef[] => pins.filter((p) => p.href !== href);

/**
 * The pin the bar lights for this page: the most specific one. A pin is at the page when its path is the page's path or a parent
 * of it, and every query value it names is in the page's query (`/hub?tab=nodes` is not at `/hub`). Longest path first, then most query.
 */
export function activePin(pins: PinRef[], pathname: string, search = ''): string | undefined {
  const here = new URLSearchParams(search);
  let best: { href: string; score: number } | undefined;
  for (const p of pins) {
    const [path, query = ''] = p.href.split('?');
    const base = path.replace(/\/+$/, '');
    if (!(pathname === path || pathname === base || (base !== '' && pathname.startsWith(`${base}/`)))) continue;
    const want = [...new URLSearchParams(query)];
    if (!want.every(([k, v]) => here.get(k) === v)) continue;
    const score = base.length * 100 + want.length;
    if (!best || score > best.score) best = { href: p.href, score };
  }
  return best?.href;
}

const toEntries = (pins: PinRef[], known: KnownPin): PinEntry[] =>
  pins.map((p) => (known(p.href) ? p.href : { href: p.href, label: p.label, icon: p.icon ?? null }));

/** The layout with this pin list saved (a layout may not exist yet: the sidebar order stays the server's). */
export function withPins(layout: NavLayout | null, pins: PinRef[], known: KnownPin): NavLayout {
  return { v: 1, order: [], place: {}, hidden: [], ...layout, pinned: toEntries(pins, known) };
}

/** A drag landed in the shortcuts: a sidebar row (`id` = its path) is pinned at `index`, a pin (`pin:<href>`) is moved there. */
export function dropPin(layout: NavLayout | null, known: KnownPin, id: string, index: number): NavLayout {
  const pins = pinsOf(layout, known);
  const href = id.startsWith('pin:') ? id.slice(4) : id;
  const pin = pins.find((p) => p.href === href) ?? known(href);
  return pin ? withPins(layout, pinAt(pins, pin, index), known) : layout ?? withPins(null, pins, known);
}

/** The keyboard path: pin the row at the end, or take it off when it is pinned. */
export function togglePin(layout: NavLayout | null, known: KnownPin, href: string): NavLayout {
  const pins = pinsOf(layout, known);
  return pins.some((p) => p.href === href) ? withPins(layout, unpin(pins, href), known) : dropPin(layout, known, href, Infinity);
}

/** How many pins of width `widths[i]` fit in `room` px; the rest go to a `more` px "+N" button. All fit: all, no button. */
export function fitPins(room: number, widths: number[], more: number): number {
  const sum = widths.reduce((s, w) => s + w, 0);
  if (sum <= room) return widths.length;
  let used = 0, n = 0;
  for (const w of widths) { if (used + w > room - more) break; used += w; n++; }
  return n;
}
