/**
 * The Studio header's sections, in bar order. A plugin's menu entry names one of these keys; an entry that names
 * none goes beside the Plugins page, wherever the Menu editor put that page (nav-build.ts). It went to `hub` until
 * 2026-12-07: arra's tab then gave Hub two tabs, the Hub page portaled its own tabs into the same tray, and Nat saw
 * one row with two underlines. A key that is not here makes a new section, placed before Settings, labelled from
 * the key.
 */
export interface SectionDef { key: string; label: string }

export const BUILTIN_SECTIONS: SectionDef[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'search', label: 'Search' },
  { key: 'memory', label: 'Memory' },
  { key: 'workspace', label: 'Workspace' },
  { key: 'history', label: 'History' },
  { key: 'hub', label: 'Hub' },
  { key: 'settings', label: 'Settings' },
];

/** The Plugins page; a menu entry with no section joins the section that holds it. */
export const PLUGINS_PAGE_ID = 'admin:/plugins';
/** Where such an entry goes when the Plugins page is not in the menu: the Plugins page's own default section. */
export const DEFAULT_SECTION = 'settings';
export const LAST_SECTION = 'settings';

/** What the header holds at most (src/menu/studio-nav.ts validateNav enforces the same on a saved menu). */
export const NAV_LIMITS = { sections: 12, tabs: 20, label: 40, also: 10, path: 200 } as const;

/** A Studio page: starts with one `/` (not `//host`), no spaces. */
export function isPagePath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= NAV_LIMITS.path && /^\/(?!\/)\S*$/.test(value);
}

const SECTION_KEY = /^[a-z][a-z0-9-]{0,31}$/;

/** The section a menu entry names, when it is a usable key; null when it names none (see PLUGINS_PAGE_ID). */
export function sectionKeyOf(raw: unknown): string | null {
  return typeof raw === 'string' && SECTION_KEY.test(raw) ? raw : null;
}

/** "fleet-tools" -> "Fleet tools", for a section only a plugin names. */
export function sectionLabel(key: string): string {
  const known = BUILTIN_SECTIONS.find((section) => section.key === key);
  if (known) return known.label;
  const words = key.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
