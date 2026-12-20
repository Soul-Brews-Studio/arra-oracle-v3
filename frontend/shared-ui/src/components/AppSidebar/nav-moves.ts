import { GROUPS, HIDDEN, encode, toArr, type Arr, type NavLayout } from './nav-layout';
import type { SidebarNode } from './nodes';

/** Moves on the id form (pure). A move that does not fit (a group into a group, a row among the groups) changes nothing. */

const isGroup = (a: Arr, id: string) => a.groups.some((g) => g.key === id);
const insert = <T,>(list: T[], i: number, x: T): T[] => { const l = [...list]; l.splice(Math.max(0, Math.min(i, l.length)), 0, x); return l; };
const shownGroups = (a: Arr) => a.groups.filter((g) => !a.hidden.includes(g.key));

/** the group a row sits in now */
const groupOf = (a: Arr, id: string): string | undefined => a.groups.find((g) => g.items.includes(id))?.key;

function without(a: Arr, id: string): Arr {
  return {
    ...a,
    groups: isGroup(a, id) ? a.groups : a.groups.map((g) => ({ ...g, items: g.items.filter((x) => x !== id) })),
    hidden: a.hidden.filter((x) => x !== id),
  };
}

/** Move a row to a group at `index`, or a group to GROUPS (index among the shown groups); either to HIDDEN. */
export function moveArr(a: Arr, id: string, to: string, index: number): Arr {
  const group = isGroup(a, id);
  if (!group && groupOf(a, id) === undefined && !a.hidden.includes(id)) return a;       // unknown id
  if (group ? to !== GROUPS && to !== HIDDEN : to === GROUPS) return a;
  if (!group && to !== HIDDEN && !a.groups.some((g) => g.key === to)) return a;
  const from = groupOf(a, id);
  const b = without(a, id);
  if (to === HIDDEN) {
    const home = !group && from ? { ...b.home, [id]: from } : b.home;
    return { ...b, home, hidden: insert(b.hidden, index, id) };
  }
  if (group) {
    const me = b.groups.find((g) => g.key === id)!;
    const rest = b.groups.filter((g) => g !== me);
    const before = shownGroups(b).filter((g) => g !== me)[index];
    return { ...b, groups: insert(rest, before ? rest.indexOf(before) : rest.length, me) };
  }
  return { ...b, groups: b.groups.map((g) => (g.key === to ? { ...g, items: insert(g.items, index, id) } : g)) };
}

/** One step up (-1) or down (+1): rows walk through every shown group in order (the first row of a group steps up to the end
 *  of the group above); groups step among the shown groups. */
export function stepArr(a: Arr, id: string, dir: -1 | 1): Arr {
  const shown = shownGroups(a);
  if (isGroup(a, id)) {
    const i = shown.findIndex((g) => g.key === id);
    if (i < 0 || i + dir < 0 || i + dir >= shown.length) return a;
    return moveArr(a, id, GROUPS, i + dir);
  }
  const c = shown.findIndex((g) => g.items.includes(id));
  if (c < 0) return a;
  const i = shown[c].items.indexOf(id);
  if (dir < 0) {
    if (i > 0) return moveArr(a, id, shown[c].key, i - 1);
    return c > 0 ? moveArr(a, id, shown[c - 1].key, shown[c - 1].items.length) : a;
  }
  if (i < shown[c].items.length - 1) return moveArr(a, id, shown[c].key, i + 1);
  return c < shown.length - 1 ? moveArr(a, id, shown[c + 1].key, 0) : a;
}

/** Put a hidden row or group back: a row at the end of the group it came from, a group where it sat. */
export function showArr(a: Arr, id: string): Arr {
  if (!a.hidden.includes(id)) return a;
  if (isGroup(a, id)) return { ...a, hidden: a.hidden.filter((x) => x !== id) };
  const home = a.home[id];
  const to = home && a.groups.some((g) => g.key === home) ? home : a.groups[0]?.key;
  return to ? moveArr(a, id, to, Infinity) : a;
}

// The same moves on the saved layout; `nodes` is the server menu the layout is read against.
const via = (nodes: SidebarNode[], layout: NavLayout | null, f: (a: Arr) => Arr): NavLayout => encode(f(toArr(nodes, layout)), layout?.pinned);

export const moveUp = (nodes: SidebarNode[], layout: NavLayout | null, id: string) => via(nodes, layout, (a) => stepArr(a, id, -1));
export const moveDown = (nodes: SidebarNode[], layout: NavLayout | null, id: string) => via(nodes, layout, (a) => stepArr(a, id, 1));
export const moveTo = (nodes: SidebarNode[], layout: NavLayout | null, id: string, to: string, index: number) => via(nodes, layout, (a) => moveArr(a, id, to, index));
export const hide = (nodes: SidebarNode[], layout: NavLayout | null, id: string) => via(nodes, layout, (a) => (a.hidden.includes(id) ? a : moveArr(a, id, HIDDEN, a.hidden.length)));
export const show = (nodes: SidebarNode[], layout: NavLayout | null, id: string) => via(nodes, layout, (a) => showArr(a, id));
/** Back to the server order: no layout at all. */
export const reset = (): NavLayout | null => null;
