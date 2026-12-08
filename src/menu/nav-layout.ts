/**
 * A menu as people and agents send it (POST /api/menu/nav, oracle_menu_set: `{ sections: [{ key, label, tabs }] }`)
 * -> the layout the Menu editor saves (src/catalog/nav-build.ts). Each tab is matched to the plugin tab it is, by
 * `id` when sent, else by path; a tab no plugin declares is a custom tab. A tab of a plugin that is on and not sent
 * becomes hidden: the menu sent is the menu shown. Tabs of plugins that are off are kept where they were sent, or
 * come back marked `new` when the plugin is turned on.
 *
 * The Menu editor also sends `hidden: true` on a tab it keeps in the list but not in the header, and empty sections
 * are dropped. The checks are validateNav's (src/menu/studio-nav.ts), so the errors read the same.
 */
import { CUSTOM, type Layout, type LayoutTab, type NavEntry } from '../catalog/nav-build.ts';
import { validateNav } from './studio-nav.ts';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function layoutFromInput(input: unknown, entries: NavEntry[]): { layout: Layout } | { error: string } {
  if (!Array.isArray(input)) return { error: 'sections must be a non-empty array' };
  const sent = input.filter((section) => !(isRecord(section) && Array.isArray(section.tabs) && section.tabs.length === 0));
  const checked = validateNav(sent);
  if ('error' in checked) return checked;
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const used = new Set<string>();
  const hidden: string[] = [];
  const sections = [];
  for (const [i, section] of checked.sections.entries()) {
    const rawTabs = (sent[i] as { tabs: unknown[] }).tabs;
    const tabs: LayoutTab[] = [];
    for (const [j, tab] of section.tabs.entries()) {
      const raw = isRecord(rawTabs[j]) ? rawTabs[j] as Record<string, unknown> : {};
      const asked = typeof raw.id === 'string' ? raw.id : null;
      if (asked && used.has(asked)) return { error: `sections[${i}].tabs[${j}]: ${tab.path} is in the menu twice` };
      let entry = asked ? byId.get(asked) : undefined;
      // Two plugins may declare one path (memory-tiers, now off, and core knowledge both declare /memory): the one
      // that is on wins, or the tab would bind to the off plugin and the on one would be hidden (Nat, 2026-12-08).
      if (!entry && !asked?.startsWith(CUSTOM)) {
        const free = entries.filter((e) => e.path === tab.path && !used.has(e.id));
        entry = free.find((e) => e.on) ?? free[0];
      }
      const id = entry ? entry.id : `${CUSTOM}${tab.path}`;
      if (used.has(id)) return { error: `sections[${i}].tabs[${j}]: ${tab.path} is in the menu twice` };
      used.add(id);
      if (raw.hidden === true) hidden.push(id);
      tabs.push(entry
        ? { id, ...(tab.label !== entry.label ? { label: tab.label } : {}) }
        : { id, label: tab.label, path: tab.path, ...(tab.also ? { also: tab.also } : {}) });
    }
    sections.push({ key: section.key, label: section.label, tabs });
  }
  for (const entry of entries) if (entry.on && !entry.hiddenByDefault && !used.has(entry.id)) hidden.push(entry.id);
  const shows = sections.some((section) => section.tabs.some((tab) =>
    !hidden.includes(tab.id) && (tab.id.startsWith(CUSTOM) || byId.get(tab.id)?.on)));
  if (!shows) return { error: 'the menu must keep at least one tab in the header' };
  return { layout: { sections, hidden } };
}

/** A saved layout (`{ v: 2, sections, hidden }`), checked enough to build from, or null. */
export function asLayout(value: unknown): Layout | null {
  if (!isRecord(value) || value.v !== 2 || !Array.isArray(value.sections) || !Array.isArray(value.hidden)) return null;
  const sectionsOk = value.sections.every((s) => isRecord(s) && typeof s.key === 'string' && typeof s.label === 'string'
    && Array.isArray(s.tabs) && s.tabs.every((t) => isRecord(t) && typeof t.id === 'string'));
  return sectionsOk && value.hidden.every((id) => typeof id === 'string') ? { sections: value.sections as Layout['sections'], hidden: value.hidden as string[] } : null;
}
