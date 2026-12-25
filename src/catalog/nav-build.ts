/**
 * The Studio header, built from the catalog (docs/design/everything-is-a-plugin.md, "How the header is built"):
 * 1. every plugin's menu entries, grouped by section, sorted by order;
 * 2. the Menu editor's saved layout on top: tabs moved, renamed, hidden, custom tabs added. The layout names tabs by
 *    id (`plugin:path`), not by copying the menu, so a tab the layout does not know still shows up, marked `new`;
 * 3. a plugin that is off keeps its rows in the editor (marked `off`) but not its tabs in the header.
 * Two views of one result: `rows` for the editor (every tab, with marks), `sections` for the header (what shows).
 * Pure: no server imports.
 */
import type { NavSection, NavTab } from '../menu/studio-nav.ts';
import { BUILTIN_SECTIONS, DEFAULT_SECTION, LAST_SECTION, NAV_LIMITS, PLUGINS_PAGE_ID, isPagePath, sectionKeyOf, sectionLabel } from './sections.ts';
import { upgradeLayoutIds } from './nav-legacy.ts';
import type { CatalogPlugin, Tier } from './types.ts';

export interface NavEntry {
  id: string; plugin: string; tier: Tier; label: string; path: string; also?: string[];
  section: string; order: number; hiddenByDefault: boolean; on: boolean;
  /** The entry named no section: it goes beside the Plugins page (sections.ts PLUGINS_PAGE_ID). */
  homeless?: boolean;
}
export interface LayoutTab { id: string; label?: string; path?: string; also?: string[] }
export interface LayoutSection { key: string; label: string; tabs: LayoutTab[] }
/** What the Menu editor saves (settings row `studio_nav`, `{ v: 2, sections, hidden }`). */
export interface Layout { sections: LayoutSection[]; hidden: string[] }

export type RowMark = 'edited' | 'new' | 'custom' | 'off' | 'hidden';
export interface NavRow {
  id: string; plugin: string | null; tier: Tier | null; label: string; path: string; also?: string[];
  hidden: boolean; on: boolean; marks: RowMark[];
  /** Where the plugin put it, for "reset this row" and the edited mark. */
  manifest?: { label: string; section: string };
}
export interface NavRowSection { key: string; label: string; rows: NavRow[] }

export const CUSTOM = 'custom:';
const rank = (key: string) => {
  const i = BUILTIN_SECTIONS.findIndex((section) => section.key === key);
  return i >= 0 ? i : BUILTIN_SECTIONS.findIndex((section) => section.key === LAST_SECTION) - 0.5;
};

/** Every tab every plugin declares, on or off, in natural order: section, then order, then catalog order. */
export function navEntries(catalog: CatalogPlugin[]): NavEntry[] {
  const out: NavEntry[] = [];
  const seen = new Set<string>();
  for (const plugin of catalog) {
    for (const entry of plugin.menu ?? []) {
      const id = `${plugin.name}:${entry.path}`;
      if (!isPagePath(entry.path) || seen.has(id)) continue;
      seen.add(id);
      const also = (entry.also ?? []).filter(isPagePath).slice(0, NAV_LIMITS.also);
      const section = sectionKeyOf(entry.section);
      out.push({
        id, plugin: plugin.name, tier: plugin.tier, label: entry.label.trim().slice(0, NAV_LIMITS.label) || plugin.name,
        path: entry.path, ...(also.length ? { also } : {}), section: section ?? DEFAULT_SECTION,
        order: entry.order ?? 1000, hiddenByDefault: entry.hidden === true, on: plugin.enabled, ...(section ? {} : { homeless: true }),
      });
    }
  }
  return out
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => rank(a.entry.section) - rank(b.entry.section) || a.entry.section.localeCompare(b.entry.section)
      || a.entry.order - b.entry.order || a.index - b.index)
    .map(({ entry }) => entry);
}

function entryRow(e: NavEntry, section: string, label: string, hidden: boolean, isNew: boolean): NavRow {
  const marks: RowMark[] = [];
  if (label !== e.label || section !== e.section) marks.push('edited');
  if (isNew) marks.push('new');
  if (!e.on) marks.push('off');
  if (hidden) marks.push('hidden');
  return {
    id: e.id, plugin: e.plugin, tier: e.tier, label, path: e.path, ...(e.also ? { also: e.also } : {}),
    hidden, on: e.on, marks, manifest: { label: e.label, section: e.section },
  };
}

function customRow(tab: LayoutTab, hidden: boolean): NavRow | null {
  if (!isPagePath(tab.path) || !tab.label) return null;
  const also = (tab.also ?? []).filter(isPagePath);
  return {
    id: tab.id, plugin: null, tier: null, label: tab.label, path: tab.path, ...(also.length ? { also } : {}),
    hidden, on: true, marks: hidden ? ['custom', 'hidden'] : ['custom'],
  };
}

/** A section the layout does not have yet goes before Settings, or last. */
function addSection(out: NavRowSection[], section: NavRowSection): void {
  const last = out.findIndex((s) => s.key === LAST_SECTION);
  if (section.key === LAST_SECTION || last < 0) out.push(section);
  else out.splice(last, 0, section);
}

/** What the header draws: shown tabs of plugins that are on, empty sections dropped, within NAV_LIMITS. */
export function headerSections(rows: NavRowSection[]): NavSection[] {
  const out: NavSection[] = [];
  for (const section of rows) {
    const tabs: NavTab[] = section.rows.filter((row) => row.on && !row.hidden).slice(0, NAV_LIMITS.tabs)
      .map((row) => ({ label: row.label, path: row.path, ...(row.also?.length ? { also: row.also } : {}) }));
    if (tabs.length) out.push({ key: section.key, label: section.label, tabs });
  }
  return out.slice(0, NAV_LIMITS.sections);
}

export function buildNav(catalog: CatalogPlugin[], saved: Layout | null): { rows: NavRowSection[]; sections: NavSection[] } {
  const layout = upgradeLayoutIds(saved);
  const entries = navEntries(catalog);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const hidden = new Set(layout?.hidden ?? []);
  const known = layout ? new Set([...layout.hidden, ...layout.sections.flatMap((s) => s.tabs.map((tab) => tab.id))]) : null;
  const placed = new Set<string>();
  const rows: NavRowSection[] = [];
  for (const section of layout?.sections ?? []) {
    const out: NavRowSection = { key: section.key, label: section.label, rows: [] };
    for (const tab of section.tabs) {
      if (placed.has(tab.id)) continue;
      const entry = byId.get(tab.id);
      const row = entry ? entryRow(entry, section.key, tab.label ?? entry.label, hidden.has(tab.id), false)
        : tab.id.startsWith(CUSTOM) ? customRow(tab, hidden.has(tab.id)) : null;
      if (!row) continue;
      placed.add(tab.id);
      out.rows.push(row);
    }
    rows.push(out);
  }
  for (const found of entries) {
    if (placed.has(found.id)) continue;
    const home = found.homeless ? rows.find((s) => s.rows.some((row) => row.id === PLUGINS_PAGE_ID)) : undefined;
    const entry = home ? { ...found, section: home.key } : found;
    let target = home ?? rows.find((s) => s.key === entry.section);
    if (!target) addSection(rows, (target = { key: entry.section, label: sectionLabel(entry.section), rows: [] }));
    const isNew = !!known && !known.has(entry.id) && !entry.hiddenByDefault;
    target.rows.push(entryRow(entry, entry.section, entry.label, hidden.has(entry.id) || entry.hiddenByDefault, isNew));
  }
  const kept = rows.filter((section) => section.rows.length);
  return { rows: kept, sections: headerSections(kept) };
}
