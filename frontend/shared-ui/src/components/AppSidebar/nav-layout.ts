import type { SidebarNode } from './nodes';

/**
 * A person's own sidebar arrangement over the server menu (ported from the NSM app-kit navlayout, pure, no React).
 * Group ids are section keys; row ids are the tab PATH (a row key `${section}/${index}` changes when the menu is reordered,
 * a path does not). Unknown ids (a page that left the menu) are ignored; a new page the layout never saw lands at the end of
 * its group in server order.
 *
 *   { v: 1, order: [ids in display order], place: { rowId: groupKey }, hidden: [ids] }
 */
export interface NavLayout { v: 1; order: string[]; place: Record<string, string>; hidden: string[]; pinned?: PinEntry[] }

/** A top-bar shortcut as saved: the page's href (known to the sidebar), or one that carries its own words. */
export type PinEntry = string | { href: string; label: string; icon?: string | null };

/** Where a row or group can be dropped: a group key, the list of groups, or the hidden zone. */
export const GROUPS = '#groups';
export const HIDDEN = '#hidden';

/** The arrangement in id form: every group (hidden ones keep their place), its shown rows, and what is hidden. */
export interface Arr {
  groups: { key: string; items: string[] }[];
  hidden: string[];
  /** The group a hidden row came from, so showing it puts it back there. */
  home: Record<string, string>;
}

export const rowId = (n: SidebarNode): string => n.path ?? n.key;

export const emptyLayout = (): NavLayout => ({ v: 1, order: [], place: {}, hidden: [] });

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

const isPinEntry = (p: unknown): p is PinEntry =>
  (typeof p === 'string' && p !== '') || (!!p && typeof p === 'object' && typeof (p as { href?: unknown }).href === 'string' && typeof (p as { label?: unknown }).label === 'string');

/** A stored value read back: anything that is not a v1 layout is no layout (null). */
export function parseLayout(raw: string | null | undefined): NavLayout | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || v.v !== 1) return null;
    const place: Record<string, string> = {};
    if (v.place && typeof v.place === 'object' && !Array.isArray(v.place)) {
      for (const [k, g] of Object.entries(v.place)) if (typeof g === 'string') place[k] = g;
    }
    const out: NavLayout = { v: 1, order: strings(v.order), place, hidden: strings(v.hidden) };
    if (Array.isArray(v.pinned)) out.pinned = v.pinned.filter(isPinEntry);        // a layout saved before pins has none
    return out;
  } catch { return null; }
}

/** The server menu in the person's order, as ids. No layout = the menu as the server sends it. */
export function toArr(nodes: SidebarNode[], layout: NavLayout | null | undefined): Arr {
  const keys = nodes.map((n) => n.key);
  const order = new Map((layout?.order ?? []).map((id, i) => [id, i] as const));
  const hidden = new Set(layout?.hidden ?? []);
  const place = layout?.place ?? {};
  const boxes = new Map<string, string[]>(keys.map((k) => [k, []]));
  const hid: string[] = [];
  const home: Record<string, string> = {};
  const seen = new Set<string>();
  for (const g of nodes) {
    for (const r of g.children ?? []) {
      const id = rowId(r);
      if (seen.has(id)) continue;
      seen.add(id);
      const where = place[id] && boxes.has(place[id]) ? place[id] : g.key;
      if (hidden.has(id)) { hid.push(id); home[id] = where; } else boxes.get(where)!.push(id);
    }
  }
  const byOrder = (ids: string[]) => ids.map((id, i) => [id, order.get(id) ?? 1e6 + i] as const).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  const hidOrder = new Map((layout?.hidden ?? []).map((id, i) => [id, i] as const));
  for (const k of keys) if (hidden.has(k)) hid.push(k);
  hid.sort((a, b) => (hidOrder.get(a) ?? 0) - (hidOrder.get(b) ?? 0));
  return { groups: byOrder(keys).map((key) => ({ key, items: byOrder(boxes.get(key)!) })), hidden: hid, home };
}

/** Back to the saved shape. */
export function encode(a: Arr, pinned?: PinEntry[]): NavLayout {
  const place: Record<string, string> = { ...a.home };
  for (const g of a.groups) for (const id of g.items) place[id] = g.key;
  return {
    v: 1,
    order: [...a.groups.map((g) => g.key), ...a.groups.flatMap((g) => g.items)],
    place,
    hidden: [...a.hidden],
    ...(pinned ? { pinned } : {}),
  };
}

export interface Arranged { nodes: SidebarNode[]; hidden: SidebarNode[] }

/** The nodes in the person's order, with what is hidden returned apart (for the hidden zone). Empty groups stay (a drop target). */
export function arrangeAll(nodes: SidebarNode[], layout: NavLayout | null | undefined): Arranged {
  const rows = new Map<string, SidebarNode>();
  for (const g of nodes) for (const r of g.children ?? []) if (!rows.has(rowId(r))) rows.set(rowId(r), r);
  const groups = new Map(nodes.map((n) => [n.key, n] as const));
  const a = toArr(nodes, layout);
  const hid = new Set(a.hidden);
  const shown = a.groups.filter((g) => !hid.has(g.key))
    .map((g) => ({ ...groups.get(g.key)!, children: g.items.map((id) => rows.get(id)!) }));
  const hidden = a.hidden.map((id) => groups.get(id) ?? rows.get(id)).filter((n): n is SidebarNode => !!n);
  return { nodes: shown, hidden };
}

/** What the sidebar draws: the person's order, hidden rows and groups gone, a group with no row left gone. */
export function arrange(nodes: SidebarNode[], layout: NavLayout | null | undefined): SidebarNode[] {
  if (!layout) return nodes;
  return arrangeAll(nodes, layout).nodes.filter((g) => (g.children?.length ?? 0) > 0);
}
