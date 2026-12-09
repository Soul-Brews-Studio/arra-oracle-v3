/**
 * Where the Studio draws its menu: the sidebar or the header (Nat 2026-12-10: "can mcp set sidebar or top menu?").
 * Until now the choice lived only in each browser (localStorage `arra:chrome-layout`), out of reach of the server and
 * of agents. It is now also one settings row (`studio_chrome_layout`), set over HTTP (POST /api/menu/layout) or MCP
 * (oracle_menu_set { layout }).
 *
 * Newest choice wins: the Studio reads this row on load and on focus, and takes it when it was set after the
 * browser's own pick (frontend/shared-ui use-chrome-layout.ts adoptServerLayout). A pick made in Settings later still
 * holds for that browser, until the next server change. No row means nothing was set: each browser keeps its own pick,
 * and the sidebar is the default.
 */
import { eq } from 'drizzle-orm';
import { db, setSetting, settings } from '../db/index.ts';

export const LAYOUT_SETTING = 'studio_chrome_layout';
export const CHROME_LAYOUTS = ['sidebar', 'header'] as const;
export type ChromeLayout = typeof CHROME_LAYOUTS[number];

export interface LayoutState {
  /** What the Studio should draw. */
  layout: ChromeLayout;
  /** `set`: someone chose it (updatedAt is when); `default`: nothing chosen, each browser keeps its own pick. */
  source: 'set' | 'default';
  updatedAt: number | null;
}

export const isChromeLayout = (value: unknown): value is ChromeLayout =>
  typeof value === 'string' && (CHROME_LAYOUTS as readonly string[]).includes(value);

export function readLayout(): LayoutState {
  const row = db.select().from(settings).where(eq(settings.key, LAYOUT_SETTING)).get();
  if (row?.value && isChromeLayout(row.value)) return { layout: row.value, source: 'set', updatedAt: row.updatedAt };
  return { layout: 'sidebar', source: 'default', updatedAt: null };
}

/** Saves the layout; a value that is not `sidebar` or `header` is refused and nothing changes. */
export function saveLayout(value: unknown): LayoutState | { error: string } {
  if (!isChromeLayout(value)) return { error: `layout must be one of: ${CHROME_LAYOUTS.join(', ')}` };
  setSetting(LAYOUT_SETTING, value);
  return readLayout();
}

/** Back to no choice: each browser keeps its own pick (sidebar unless it picked the header). */
export function resetLayout(): LayoutState {
  setSetting(LAYOUT_SETTING, null);
  return readLayout();
}
