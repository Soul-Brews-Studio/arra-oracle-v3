/**
 * The Studio header's sections, in bar order. A plugin's menu entry names one of these keys; an entry that names
 * none goes to `hub` (decided 2026-12-07, open question 2 of docs/design/everything-is-a-plugin.md: only `arra` is
 * affected, and Hub is where the fleet's other tools already live). A key that is not here makes a new section,
 * placed before Settings, labelled from the key.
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

export const DEFAULT_SECTION = 'hub';
export const LAST_SECTION = 'settings';

/** What the header holds at most (src/menu/studio-nav.ts validateNav enforces the same on a saved menu). */
export const NAV_LIMITS = { sections: 12, tabs: 20, label: 40, also: 10, path: 200 } as const;

/** A Studio page: starts with one `/` (not `//host`), no spaces. */
export function isPagePath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= NAV_LIMITS.path && /^\/(?!\/)\S*$/.test(value);
}

const SECTION_KEY = /^[a-z][a-z0-9-]{0,31}$/;

/** The section a menu entry lands in: its own key when it is a usable one, else `hub`. */
export function sectionKeyOf(raw: unknown): string {
  return typeof raw === 'string' && SECTION_KEY.test(raw) ? raw : DEFAULT_SECTION;
}

/** "fleet-tools" -> "Fleet tools", for a section only a plugin names. */
export function sectionLabel(key: string): string {
  const known = BUILTIN_SECTIONS.find((section) => section.key === key);
  if (known) return known.label;
  const words = key.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
