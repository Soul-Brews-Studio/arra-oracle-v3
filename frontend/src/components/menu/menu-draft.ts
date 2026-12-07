/**
 * The Menu editor's draft: the rows GET /api/menu/nav returns (src/catalog/nav-build.ts NavRowSection), changed
 * locally, then sent back whole as POST /api/menu/nav { sections } (src/menu/nav-layout.ts reads it). Pure helpers,
 * so the page and the row components stay small.
 */
export type Tier = 'core' | 'standard' | 'extra';
export type RowMark = 'edited' | 'new' | 'custom' | 'off' | 'hidden';
export interface NavRow {
  id: string; plugin: string | null; tier: Tier | null; label: string; path: string; also?: string[];
  hidden: boolean; on: boolean; marks: RowMark[]; manifest?: { label: string; section: string };
}
export interface RowSection { key: string; label: string; rows: NavRow[] }
export interface NavState { sections: unknown[]; rows: RowSection[]; source: 'default' | 'custom'; updatedAt: number | null; warning?: string }

export const SECTION_ID = 'section:';
export const NAV_LIMITS = { sections: 12, tabs: 20, label: 40 } as const;

/** The body POST /api/menu/nav takes: every row, in place, with its id and whether it is hidden. */
export function toBody(draft: RowSection[]) {
  return {
    sections: draft.filter((s) => s.rows.length).map((s) => ({
      key: s.key,
      label: s.label,
      tabs: s.rows.map((r) => ({ id: r.id, label: r.label, path: r.path, ...(r.also?.length ? { also: r.also } : {}), ...(r.hidden ? { hidden: true } : {}) })),
    })),
  };
}

/** Marks as they will be once saved: edited when the label or section moved away from the plugin's. */
export function marksOf(row: NavRow, sectionKey: string): RowMark[] {
  const marks: RowMark[] = row.marks.filter((m) => m === 'new' || m === 'off' || m === 'custom');
  if (row.manifest && (row.label !== row.manifest.label || sectionKey !== row.manifest.section)) marks.unshift('edited');
  if (row.hidden) marks.push('hidden');
  return marks;
}

export function findRow(draft: RowSection[], id: string): { si: number; ri: number } | null {
  for (const [si, s] of draft.entries()) {
    const ri = s.rows.findIndex((r) => r.id === id);
    if (ri >= 0) return { si, ri };
  }
  return null;
}

/** Move a row to section `toKey`, before row `beforeId` (or last). */
export function moveRow(draft: RowSection[], id: string, toKey: string, beforeId?: string): RowSection[] {
  const at = findRow(draft, id);
  if (!at) return draft;
  const row = draft[at.si].rows[at.ri];
  const without = draft.map((s, si) => (si === at.si ? { ...s, rows: s.rows.filter((r) => r.id !== id) } : s));
  return without.map((s) => {
    if (s.key !== toKey) return s;
    const i = beforeId ? s.rows.findIndex((r) => r.id === beforeId) : -1;
    const rows = [...s.rows];
    rows.splice(i < 0 ? rows.length : i, 0, row);
    return { ...s, rows };
  });
}

export function patchRow(draft: RowSection[], id: string, patch: Partial<NavRow>): RowSection[] {
  return draft.map((s) => ({ ...s, rows: s.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

/** Remove a section: its custom tabs go with it, each plugin tab goes back to the section its plugin names. */
export function removeSection(draft: RowSection[], key: string): RowSection[] {
  const gone = draft.find((s) => s.key === key);
  let next = draft.filter((s) => s.key !== key);
  for (const row of gone?.rows ?? []) {
    if (!row.manifest) continue;
    const home = row.manifest.section;
    if (!next.some((s) => s.key === home)) next = [...next, { key: home, label: home.charAt(0).toUpperCase() + home.slice(1), rows: [] }];
    next = next.map((s) => (s.key === home ? { ...s, rows: [...s.rows, { ...row, label: row.manifest!.label }] } : s));
  }
  return next;
}

export function customRow(label: string, path: string): NavRow {
  return { id: `custom:${path}`, plugin: null, tier: null, label, path, hidden: false, on: true, marks: ['custom'] };
}

/** "/map?view=planets" -> 1 query key the URL must have; "/map" -> 0. */
export function queryKeys(path: string): number {
  const query = path.split('?')[1];
  return query ? [...new URLSearchParams(query).keys()].length : 0;
}

export const KEY_RE = /^[a-z][a-z0-9-]{0,31}$/;
