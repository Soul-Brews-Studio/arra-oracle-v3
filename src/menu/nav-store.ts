/**
 * The Studio header, live: built from the plugin catalog (src/catalog/) with the Menu editor's layout on top. The
 * layout is one settings row (`studio_nav`, `{ v: 2, sections, hidden }`); no row means every plugin's tabs where
 * the plugins put them. A row from before the catalog (a whole menu, saved as an array) is read as a menu sent by
 * hand. Read on every request, so a change made through the MCP tools, from another process on the same database,
 * shows on the next page load.
 */
import { eq } from 'drizzle-orm';
import { db, setSetting, settings } from '../db/index.ts';
import { readCatalog } from '../catalog/catalog.ts';
import { buildNav, navEntries, type Layout, type NavEntry, type NavRowSection } from '../catalog/nav-build.ts';
import { describeNav, type NavSection } from './studio-nav.ts';
import { asLayout, layoutFromInput } from './nav-layout.ts';

export const NAV_SETTING = 'studio_nav';

export interface NavState {
  /** What the header draws. */
  sections: NavSection[];
  /** What the Menu editor lists: every tab of every plugin, with marks (edited, new, custom, off, hidden). */
  rows: NavRowSection[];
  source: 'default' | 'custom';
  updatedAt: number | null;
  /** Set when a saved layout exists but cannot be used; the plugins' own layout is served instead. */
  warning?: string;
}

function savedLayout(entries: NavEntry[]): { layout: Layout | null; updatedAt: number | null; warning?: string } {
  const row = db.select().from(settings).where(eq(settings.key, NAV_SETTING)).get();
  if (!row?.value) return { layout: null, updatedAt: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.value);
  } catch {
    return { layout: null, updatedAt: row.updatedAt, warning: 'the saved menu is not valid JSON; showing the default' };
  }
  if (Array.isArray(parsed)) {
    const converted = layoutFromInput(parsed, entries);
    if ('error' in converted) return { layout: null, updatedAt: row.updatedAt, warning: `the saved menu was not used: ${converted.error}` };
    return { layout: converted.layout, updatedAt: row.updatedAt };
  }
  const layout = asLayout(parsed);
  return layout ? { layout, updatedAt: row.updatedAt } : { layout: null, updatedAt: row.updatedAt, warning: 'the saved menu was not used: unknown shape' };
}

export function readNav(): NavState {
  const catalog = readCatalog();
  const saved = savedLayout(navEntries(catalog));
  const built = buildNav(catalog, saved.layout);
  return {
    sections: built.sections,
    rows: built.rows,
    source: saved.layout ? 'custom' : 'default',
    updatedAt: saved.updatedAt,
    ...(saved.warning ? { warning: saved.warning } : {}),
  };
}

/** Saves a menu as the layout after checking it; returns the problem instead when it does not pass. */
export function saveNav(input: unknown): NavState | { error: string } {
  const converted = layoutFromInput(input, navEntries(readCatalog()));
  if ('error' in converted) return converted;
  setSetting(NAV_SETTING, JSON.stringify({ v: 2, ...converted.layout }));
  return readNav();
}

/** Back to every plugin's own layout. */
export function resetNav(): NavState {
  setSetting(NAV_SETTING, null);
  return readNav();
}

/** What GET and POST /api/menu/nav answer: the state, plus a one-line-per-section outline for people and agents. */
export function withOutline(state: NavState): NavState & { outline: string } {
  return { ...state, outline: describeNav(state.sections) };
}
