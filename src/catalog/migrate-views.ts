/**
 * The one-time move of saved state when Map, Planets, Map 3D and Graph 3D became pages of one plugin, `views`
 * (#3144, Soul-Brews-Studio/arra-views). Four built-in plugins had four saved names; one installed plugin has one.
 *
 * - `plugin_state` (`{ name: { enabled?, config? } }`): the entries `map`, `planets`, `map3d`, `graph3d` fold into
 *   `views`. A view that was off becomes `views.config.<id>Enabled = false`; `views.enabled` is false only when all four
 *   were off. The settings are renamed (`map3d.spread` -> `map3dSpread`, `graph3d.radius` -> `graph3dRadius`).
 *   An existing `views` value always wins, key by key, and its `enabled` is never touched.
 * - `studio_nav` (`{ v: 2, sections, hidden }`): every tab id and hidden id `map:/map` ... `graph3d:/map?view=graph3d`
 *   becomes `views:<same path>`, in place; a view that was off is added to `hidden`, because a tab the saved layout
 *   does not know shows up marked new.
 * - Nothing is deleted: the old entries and ids are written once to the settings row `views_migration_backup`, which
 *   a later run never overwrites. Rolling core back means restoring the old keys from it by hand.
 *
 * It is idempotent without a marker: it acts only while an old key or an old id exists. `migrateViews` is pure (the
 * tested half); `migrateViewsSettings` reads and writes the two rows and is called once at server start by
 * `wireCatalog` (src/catalog/boot.ts), before the catalog is first read. It never throws: boot must not stop on it.
 * Plugin state and a nav that cannot be read are left as they are.
 */
import { getSetting, setSetting } from '../db/index.ts';
import { asLayout } from '../menu/nav-layout.ts';
import { NAV_SETTING } from '../menu/nav-store.ts';
import { PLUGIN_STATE_SETTING } from './state.ts';

export const VIEWS = 'views';
export const BACKUP_SETTING = 'views_migration_backup';
const IDS = ['map', 'planets', 'map3d', 'graph3d'] as const;
type ViewId = typeof IDS[number];
const PATHS: Record<ViewId, string> = { map: '/map', planets: '/map?view=planets', map3d: '/map?view=map3d', graph3d: '/map?view=graph3d' };
const RENAMES: Partial<Record<ViewId, Record<string, string>>> = {
  map3d: { spread: 'map3dSpread', limit: 'map3dLimit', spin: 'map3dSpin' },
  graph3d: { radius: 'graph3dRadius', spin: 'graph3dSpin' },
};
const newId = (id: ViewId) => `${VIEWS}:${PATHS[id]}`;
const OLD_TO_NEW = new Map(IDS.map((id) => [`${id}:${PATHS[id]}`, newId(id)]));
const NEW_IDS = new Set(OLD_TO_NEW.values());

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export interface ViewsBackup { plugin_state: Record<string, unknown>; studio_nav_ids: string[] }
export interface ViewsMigration {
  state: unknown;
  nav: unknown;
  changed: boolean;
  stateChanged: boolean;
  navChanged: boolean;
  /** What the first run keeps; null when there was nothing to migrate. */
  backup: ViewsBackup | null;
}

/** The plugin_state half. `off` lists the views whose old entry said `enabled: false`. */
function foldState(state: unknown): { state: unknown; off: ViewId[]; old: Record<string, unknown> } {
  if (!isRecord(state)) return { state, off: [], old: {} };
  const old: Record<string, unknown> = {};
  for (const id of IDS) if (id in state) old[id] = state[id];
  if (!Object.keys(old).length) return { state, off: [], old };
  const off = IDS.filter((id) => isRecord(old[id]) && old[id].enabled === false);
  const current = state[VIEWS];
  // `views` is something we cannot merge into (not an object): leave the row alone, keep the old keys for the next try.
  if (current !== undefined && !isRecord(current)) return { state, off, old };
  const config: Record<string, unknown> = isRecord(current) && isRecord(current.config) ? { ...current.config } : {};
  const fill = (key: string, value: unknown) => { if (!(key in config)) config[key] = value; };
  for (const id of off) fill(`${id}Enabled`, false);
  for (const id of IDS) {
    const saved = isRecord(old[id]) && isRecord(old[id].config) ? old[id].config : {};
    for (const [from, to] of Object.entries(RENAMES[id] ?? {})) if (typeof saved[from] === 'number') fill(to, saved[from]);
  }
  const next: Record<string, unknown> = { ...state };
  for (const id of IDS) delete next[id];
  const merged: Record<string, unknown> = isRecord(current) ? { ...current } : {};
  if (Object.keys(config).length) merged.config = config;
  // A new `views` is off only when every old view was; an existing one keeps its switch.
  if (current === undefined && IDS.every((id) => isRecord(old[id]) && old[id].enabled === false)) merged.enabled = false;
  if (Object.keys(merged).length) next[VIEWS] = merged;
  return { state: next, off, old };
}

/** The studio_nav half: new ids in place, no duplicates, off views hidden. Returns the old ids it saw. */
function foldNav(nav: unknown, off: ViewId[]): { nav: unknown; seen: string[]; changed: boolean } {
  const layout = asLayout(nav);
  if (!layout) return { nav, seen: [], changed: false };
  const seen: string[] = [];
  const rename = (id: string) => {
    const to = OLD_TO_NEW.get(id);
    if (to && !seen.includes(id)) seen.push(id);
    return to ?? id;
  };
  const placed = new Set<string>();
  const sections = layout.sections.map((section) => ({
    ...section,
    tabs: section.tabs.flatMap((tab) => {
      const id = rename(tab.id);
      if (NEW_IDS.has(id)) { if (placed.has(id)) return []; placed.add(id); }
      return [id === tab.id ? tab : { ...tab, id }];
    }),
  }));
  const hidden: string[] = [];
  for (const entry of layout.hidden) {
    const id = rename(entry);
    if (!(NEW_IDS.has(id) && hidden.includes(id))) hidden.push(id);
  }
  // One plugin shows all four tabs: the ones that were off stay off the header.
  for (const id of off) if (!hidden.includes(newId(id))) hidden.push(newId(id));
  const changed = seen.length > 0 || hidden.length !== layout.hidden.length || hidden.some((id, i) => id !== layout.hidden[i]);
  return { nav: changed ? { ...(nav as Record<string, unknown>), sections, hidden } : nav, seen, changed };
}

export function migrateViews(state: unknown, nav: unknown): ViewsMigration {
  const folded = foldState(state);
  const oldKeys = Object.keys(folded.old);
  const stateChanged = folded.state !== state;
  // The nav is rewritten while an old id is in it, or while the state still has old keys that say a view is off.
  const navFold = foldNav(nav, oldKeys.length ? folded.off : []);
  const changed = stateChanged || navFold.changed;
  return {
    state: folded.state,
    nav: navFold.nav,
    changed,
    stateChanged,
    navChanged: navFold.changed,
    backup: changed ? { plugin_state: folded.old, studio_nav_ids: navFold.seen } : null,
  };
}

export interface SettingsIo { get: (key: string) => string | null; set: (key: string, value: string | null) => void }
const REAL: SettingsIo = { get: getSetting, set: setSetting };

function parse(raw: string | null): unknown {
  if (raw === null) return undefined;
  try { return JSON.parse(raw); } catch { return undefined; }
}

/**
 * Reads both rows, migrates, writes. Order: the backup first (only if absent), then the nav, then plugin_state last:
 * the old keys in plugin_state are what makes a half-finished run try again at the next start.
 * Returns what it did, for the log line and the tests.
 */
export function migrateViewsSettings(io: SettingsIo = REAL, now: () => Date = () => new Date()): { changed: boolean; error?: string } {
  try {
    const result = migrateViews(parse(io.get(PLUGIN_STATE_SETTING)), parse(io.get(NAV_SETTING)));
    if (!result.changed) return { changed: false };
    if (io.get(BACKUP_SETTING) === null) io.set(BACKUP_SETTING, JSON.stringify({ at: now().toISOString(), ...result.backup }));
    if (result.navChanged) io.set(NAV_SETTING, JSON.stringify(result.nav));
    if (result.stateChanged) io.set(PLUGIN_STATE_SETTING, JSON.stringify(result.state));
    return { changed: true };
  } catch (error) {
    return { changed: false, error: error instanceof Error ? error.message : String(error) };
  }
}
