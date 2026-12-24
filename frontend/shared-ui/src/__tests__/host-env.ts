/** A browser page for the host tests. `openStudio` is a fresh page load at an address, with what this browser stored before. */
import { Browser, type Tab } from './browser-tabs';

export const PAGE = 'http://localhost:47778';
export const stored = new Map<string, string>();
/** The names this browser holds, without the mark that its storage is in order. */
export const kept = () => [...stored.keys()].filter((k) => k !== 'arra-server-keys');
const browser = new Browser();
browser.store = stored;
let tab: Tab;
/** The last page load: what its address bar says and how often it asked for a reload. */
export const page = { get href() { return tab.href; }, get reloads() { return tab.reloads; } };

export async function openStudio(href: string, before: Record<string, string> = {}): Promise<Tab['studio']> {
  stored.clear();
  for (const [k, v] of Object.entries(before)) stored.set(k, v);
  return reopen(href);
}

/** The next page load in the same browser. */
export async function reopen(href: string): Promise<Tab['studio']> {
  tab = browser.open('now', href);
  return tab.studio;
}

/** The globals of a page, for a test file that imports the modules themselves, once. */
export function pageAt(href: string): void {
  const u = new URL(href);
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { stored.set(k, v); }, removeItem: (k: string) => { stored.delete(k); } },
    window: {
      location: { origin: u.origin, hostname: u.hostname, port: u.port, protocol: u.protocol, search: u.search, href, reload: () => {} },
      history: { state: null, replaceState: () => {} },
    },
  });
}
