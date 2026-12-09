/**
 * The plugin SDK's host side: what a page module (ESM, or a WASM app behind its glue) can ask of Studio and of
 * the arra server, as ctx.host — and as window.arraHost while the scene is mounted, so wasm-bindgen code reaches
 * it with a plain extern (office-8bit's bridge reads window globals the same way). docs/design/plugin-sdk.md.
 *
 * Slots the engine owns (Nat 2026-12-07: "we have to cut the slot and hold it there"): the title row under the
 * submenu (title(), controls) — a plugin fills them and never places its own header. Data in: api/fetchJson and
 * live.stats over the ping socket. Back out: navigate, chrome.subnav and chrome.sidebar, config (the plugin's own settings, the same
 * POST the Plugins page and oracle_plugin_set use) and menu (the header, as oracle_menu_set).
 */
import { formatD, formatN, getLocale, scoped, setSidebarMode, subscribeI18n, type TFunction } from '@ui-oracle/shared-ui';
import { apiUrl, liveSocket } from '../api/oracle';

export type SceneTitle = { title: string; meta?: string; icon?: string };
export type SubnavMode = 'shown' | 'collapsed';
export type SidebarMode = 'shown' | 'collapsed';

/** The SDK number this host speaks: the server half reports the same one (src/plugins/sdk/version.ts, GET /api/plugins/sdk). */
export const SDK_VERSION = '0.2.7';

export interface PluginHost {
  /** The plugin's name in the catalog. */
  plugin: string;
  /** `window.arraHost.sdk.version`: below 1.0 a minor bump may break a plugin, a patch never does (docs/design/plugin-sdk.md). */
  sdk: { version: string };
  /** Fill the engine's title slot: { title, meta?, icon? (an <svg> string) }. */
  title(t: SceneTitle): void;
  /** The right-hand slot of the title row: append your controls here (removed for you on unmount). */
  controls: HTMLElement | null;
  /** URL of a file this plugin serves beside its page (ui[] in plugin.json): wasm glue, .wasm, sprites. */
  ui(file: string): string;
  /** `/api/...` on the server this Studio is connected to. */
  api(path: string): string;
  fetchJson<T = unknown>(path: string, init?: RequestInit): Promise<T>;
  /** Go to another Studio page (keeps ?host= and history). */
  navigate(path: string): void;
  /** `subnav`: fold or show the page-tab row (header layout). `sidebar`: fold the sidebar to its icon rail or show it (sidebar layout); not saved, lifted when the scene unmounts. */
  chrome: { subnav(mode: SubnavMode): void; sidebar(mode: SidebarMode): void };
  config: { get(): Promise<Record<string, unknown>>; set(values: Record<string, unknown>): Promise<unknown> };
  menu: { get(): Promise<unknown>; set(sections: unknown[]): Promise<unknown> };
  live: { stats(since: number): Promise<{ searches: number; learnings: number; since: number } | null> };
  /**
   * Text in the user's language (SDK 0.2.6, #3161): `t('title')` tries `<plugin>.title` (this plugin's own catalog, plugin.json `i18n`),
   * then core's `title`, in the active language, then `en`, then the key itself. `{name}` variables, `count` plurals, `{n:number}` and
   * `{when:date}` through `Intl`. Pages that are React components use `useT('<plugin>')` from `@arra/ui` instead, which re-renders by itself.
   */
  t: TFunction;
  /** The active language (`en`, `th`). */
  locale(): string;
  /** Called when the language or a catalog changes (a mount()-style page re-reads its strings there). Returns the unsubscribe. */
  onLocale(fn: (locale: string) => void): () => void;
  /** `Intl.NumberFormat` and `Intl.DateTimeFormat` in the active language. */
  number(value: number, options?: Intl.NumberFormatOptions): string;
  date(value: Date | number | string, options?: Intl.DateTimeFormatOptions): string;
  /** A named dataset the host fetches and shares across plugins (cached 60 s): see DATASETS. */
  data<T = unknown>(name: DatasetName, params?: Record<string, string>): Promise<T>;
}

/**
 * Data the host sends in by name, so a plugin asks for "map3d", not for an endpoint (Nat 2026-12-07: "host send
 * data in the brain plugin"). One fetch serves every plugin that asks within 60 s (Map, Brain, Map 3D share map3d).
 */
export const DATASETS = {
  map3d: '/api/map3d',
  oracles: '/api/oracles',
  stats: '/api/stats',
  metrics: '/api/metrics',
  search: '/api/v1/search',
} as const;
export type DatasetName = keyof typeof DATASETS;
const shared = new Map<string, { at: number; value: Promise<unknown> }>();

/** The tray (third header row) folds away while a scene asks, and comes back when it unmounts. */
export function setSubnav(mode: SubnavMode) {
  if (mode === 'collapsed') document.documentElement.dataset.subnav = 'collapsed';
  else delete document.documentElement.dataset.subnav;
}

export function createHost(plugin: string, slots: { setTitle: (t: SceneTitle) => void; controls: HTMLElement | null }): PluginHost {
  const fetchJson = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    // content-type only with a body: a bare GET stays a simple request, as the plugin's own fetch was (no preflight)
    const headers = init?.body ? { 'content-type': 'application/json', ...(init.headers ?? {}) } : init?.headers;
    const res = await fetch(apiUrl(path), { ...init, headers });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error((body as { error?: string } | null)?.error ?? `${init?.method ?? 'GET'} ${path}: HTTP ${res.status}`);
    return ((body as { data?: T } | null)?.data ?? body) as T;
  };
  const post = (path: string, body: unknown) => fetchJson(path, { method: 'POST', body: JSON.stringify(body) });
  return {
    plugin,
    sdk: { version: SDK_VERSION },
    title: (t) => slots.setTitle(t),
    controls: slots.controls,
    ui: (file) => apiUrl(`/api/plugins/${encodeURIComponent(plugin)}/ui/${encodeURIComponent(file)}`),
    api: apiUrl,
    fetchJson,
    navigate: (path) => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); },
    chrome: { subnav: setSubnav, sidebar: setSidebarMode },
    config: {
      get: async () => {
        const list = await fetchJson<Array<{ name: string; config?: Record<string, { value?: unknown }> }>>('/api/plugins/catalog');
        const me = (Array.isArray(list) ? list : (list as { plugins?: typeof list }).plugins ?? []).find((p) => p.name === plugin);
        return Object.fromEntries(Object.entries(me?.config ?? {}).map(([k, f]) => [k, f?.value]));
      },
      set: (values) => post(`/api/plugins/catalog/${encodeURIComponent(plugin)}`, { config: values }),
    },
    menu: { get: () => fetchJson('/api/menu/nav'), set: (sections) => post('/api/menu/nav', { sections }) },
    t: scoped(plugin),
    locale: getLocale,
    onLocale: (fn) => subscribeI18n(() => fn(getLocale())),
    number: formatN,
    date: formatD,
    live: { stats: async (since) => (await liveSocket()?.stats(since)) ?? null },
    data: <T,>(name: DatasetName, params?: Record<string, string>) => {
      const path = `${DATASETS[name]}${params ? `?${new URLSearchParams(params)}` : ''}`;
      const hit = shared.get(path);
      if (hit && Date.now() - hit.at < 60_000) return hit.value as Promise<T>;
      const value = fetchJson<T>(path);
      shared.set(path, { at: Date.now(), value });
      value.catch(() => shared.delete(path));   // a failed fetch is not remembered
      return value;
    },
  };
}
