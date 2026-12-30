/**
 * Menu ids that changed plugin when a plugin was split. A saved layout (settings row `studio_nav`) names tabs by
 * `plugin:path`; the Studio pages of `knowledge` became the plugins tiers, traces and knowledge-feed (#3353), so a layout
 * saved before still says `knowledge:/memory`. buildNav reads it through `upgradeLayoutIds`, so the tab keeps its place,
 * label and hidden mark. Nothing is rewritten on disk: the next Menu editor save writes the new ids.
 */
import type { Layout } from './nav-build.ts';

export const LEGACY_NAV_IDS: Record<string, string> = {
  'knowledge:/memory': 'tiers:/memory',
  'knowledge:/traces': 'traces:/traces',
  'knowledge:/feed': 'knowledge-feed:/feed',
};

export function upgradeLayoutIds(layout: Layout | null): Layout | null {
  if (!layout) return layout;
  const seen = new Set<string>();
  const once = (id: string) => { const next = LEGACY_NAV_IDS[id] ?? id; if (seen.has(next)) return null; seen.add(next); return next; };
  const sections = layout.sections.map((section) => ({
    ...section,
    tabs: section.tabs.flatMap((tab) => { const id = once(tab.id); return id === null ? [] : [id === tab.id ? tab : { ...tab, id }]; }),
  }));
  const hidden = layout.hidden.map((id) => LEGACY_NAV_IDS[id] ?? id).filter((id, i, all) => all.indexOf(id) === i);
  return { sections, hidden };
}
