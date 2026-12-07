/**
 * Where the Studio header menu is kept: one settings row (`studio_nav`) holding the sections as JSON. No row, or an
 * empty one, means the default (src/menu/studio-nav.ts). Read on every request, so a change made through the MCP
 * tools, from another process on the same database, shows on the next page load.
 */
import { eq } from 'drizzle-orm';
import { db, setSetting, settings } from '../db/index.ts';
import { DEFAULT_NAV, describeNav, validateNav, type NavSection } from './studio-nav.ts';

export const NAV_SETTING = 'studio_nav';

export interface NavState {
  sections: NavSection[];
  source: 'default' | 'custom';
  updatedAt: number | null;
  /** Set when a saved menu exists but cannot be used; the default is served instead. */
  warning?: string;
}

export function readNav(): NavState {
  const row = db.select().from(settings).where(eq(settings.key, NAV_SETTING)).get();
  if (!row?.value) return { sections: DEFAULT_NAV, source: 'default', updatedAt: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.value);
  } catch {
    return { sections: DEFAULT_NAV, source: 'default', updatedAt: row.updatedAt, warning: 'the saved menu is not valid JSON; showing the default' };
  }
  const checked = validateNav(parsed);
  if ('error' in checked) {
    return { sections: DEFAULT_NAV, source: 'default', updatedAt: row.updatedAt, warning: `the saved menu was not used: ${checked.error}` };
  }
  return { sections: checked.sections, source: 'custom', updatedAt: row.updatedAt };
}

/** Saves a whole menu after checking it; returns the problem instead when it does not pass. */
export function saveNav(input: unknown): NavState | { error: string } {
  const checked = validateNav(input);
  if ('error' in checked) return checked;
  setSetting(NAV_SETTING, JSON.stringify(checked.sections));
  return readNav();
}

/** Back to the default menu. */
export function resetNav(): NavState {
  setSetting(NAV_SETTING, null);
  return readNav();
}

/** What GET and POST /api/menu/nav answer: the state, plus a one-line-per-section outline for people and agents. */
export function withOutline(state: NavState): NavState & { outline: string } {
  return { ...state, outline: describeNav(state.sections) };
}
