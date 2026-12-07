/**
 * The Studio header's two-level menu (Nat 2026-11-25): sections in the top bar, and each section's pages as tabs in
 * the tray under it. Since 2026-12-07 every tab belongs to a plugin (src/catalog/): this file holds the rules and the
 * default (what the built-in plugins declare); GET /api/menu/nav builds the live header (src/menu/nav-store.ts), the
 * header draws whatever it gets, and the MCP tools oracle_menu / oracle_menu_set read and write the same thing. frontend/shared-ui/src/sections.ts keeps a copy of the default for when the server
 * cannot be reached; tests/build/studio-nav-default.test.ts fails if the two differ.
 *
 * A tab is active when the URL is its path or under it, or under one of `also`. A `?key=value` in the path must match
 * too. The root path `/` matches only itself. When several tabs match, the most specific wins: a matching query
 * first, then the longest path. No server imports (src/catalog's builders are pure too), so the frontend copy can be
 * checked against it.
 */

import { BUILTIN_PLUGINS } from '../catalog/builtin.ts';
import { buildNav } from '../catalog/nav-build.ts';
import { resolveCatalog } from '../catalog/resolve.ts';
import { NAV_LIMITS, isPagePath } from '../catalog/sections.ts';

export { NAV_LIMITS };
export interface NavTab { label: string; path: string; also?: string[] }
export interface NavSection { key: string; label: string; tabs: NavTab[] }

/** The header with every built-in plugin at its defaults and nothing saved: what the built-in manifests declare
 *  (src/catalog/builtin.ts). The live header adds installed plugins and the Menu editor's layout (nav-store.ts). */
export const DEFAULT_NAV: NavSection[] = buildNav(resolveCatalog({ builtin: BUILTIN_PLUGINS }), null).sections;

const KEY = /^[a-z][a-z0-9-]{0,31}$/;

function label(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length >= 1 && text.length <= NAV_LIMITS.label ? text : null;
}

/** Checks a whole menu and returns it trimmed, or the first problem found, named by where it is. */
export function validateNav(input: unknown): { sections: NavSection[] } | { error: string } {
  if (!Array.isArray(input) || input.length === 0) return { error: 'sections must be a non-empty array' };
  if (input.length > NAV_LIMITS.sections) return { error: `at most ${NAV_LIMITS.sections} sections` };
  const keys = new Set<string>();
  const sections: NavSection[] = [];
  for (const [i, raw] of input.entries()) {
    const at = `sections[${i}]`;
    if (!raw || typeof raw !== 'object') return { error: `${at} must be an object` };
    const { key, label: rawLabel, tabs } = raw as Record<string, unknown>;
    if (typeof key !== 'string' || !KEY.test(key)) return { error: `${at}.key must be lowercase letters, digits or - (got ${JSON.stringify(key)})` };
    if (keys.has(key)) return { error: `${at}.key "${key}" is used twice` };
    keys.add(key);
    const sectionLabel = label(rawLabel);
    if (!sectionLabel) return { error: `${at}.label must be 1-${NAV_LIMITS.label} characters` };
    if (!Array.isArray(tabs) || tabs.length === 0 || tabs.length > NAV_LIMITS.tabs) return { error: `${at}.tabs must hold 1-${NAV_LIMITS.tabs} tabs` };
    const out: NavTab[] = [];
    for (const [j, tab] of tabs.entries()) {
      const tabAt = `${at}.tabs[${j}]`;
      if (!tab || typeof tab !== 'object') return { error: `${tabAt} must be an object` };
      const { label: rawTabLabel, path, also } = tab as Record<string, unknown>;
      const tabLabel = label(rawTabLabel);
      if (!tabLabel) return { error: `${tabAt}.label must be 1-${NAV_LIMITS.label} characters` };
      if (!isPagePath(path)) return { error: `${tabAt}.path must be a Studio page starting with / (got ${JSON.stringify(path)})` };
      if (also !== undefined && (!Array.isArray(also) || also.length > NAV_LIMITS.also || !also.every(isPagePath))) {
        return { error: `${tabAt}.also must be up to ${NAV_LIMITS.also} paths starting with /` };
      }
      out.push({ label: tabLabel, path, ...(Array.isArray(also) && also.length ? { also: [...also] as string[] } : {}) });
    }
    sections.push({ key, label: sectionLabel, tabs: out });
  }
  return { sections };
}

/** One line per section, for people and agents: `2. Search [search]: Search /search · Ask /ask · …`. */
export function describeNav(sections: NavSection[]): string {
  return sections
    .map((section, i) => `${i + 1}. ${section.label} [${section.key}]: ${section.tabs.map((tab) => `${tab.label} ${tab.path}`).join(' · ')}`)
    .join('\n');
}
