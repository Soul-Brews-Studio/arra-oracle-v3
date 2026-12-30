/**
 * The small `ctx.host` members (#3133): plugin, config, log, tenant, settings, menu. Each is a thin call into code
 * core already has, so a plugin gets the same rules the Studio and the MCP tools get.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { registerPeerToken, revokePeer } from '@/mcp/peer-tokens.ts';
import { join } from 'node:path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { getSetting, setSetting, sqlite } from '@/db/index.ts';
import { readPluginState } from '@/catalog/state.ts';
import { activeTenantId, currentTenantId, tenantDataPath, tenantSql } from '@/middleware/tenant.ts';
import { requestIdFor } from '@/middleware/correlation.ts';
import { SESSION_COOKIE_NAME, isAuthenticated } from '@/routes/auth/session.ts';
import type { HostAuth, HostConfig, HostJson, HostLog, HostMenu, HostPlugin, HostSettings, HostTenant } from './types.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export interface MemberPlugin { name: string; version: string; dir: string; config?: unknown; savedConfig?: boolean }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The manifest `config` with what was saved on top (Plugins page, oracle_plugin_set), read now. A broken database means the manifest's. */
export function mergedConfig(plugin: Pick<MemberPlugin, 'name' | 'config' | 'savedConfig'>): Record<string, unknown> {
  const base = isRecord(plugin.config) ? plugin.config : {};
  if (plugin.savedConfig === false) return { ...base };
  try {
    const saved = readPluginState()[plugin.name]?.config;
    return saved ? { ...base, ...saved } : { ...base };
  } catch { return { ...base }; }
}

export const createHostConfig = (plugin: MemberPlugin): HostConfig => ({ get: () => mergedConfig(plugin) });

export function createHostPlugin(plugin: MemberPlugin, dataRoot?: string): HostPlugin {
  return {
    name: plugin.name,
    version: plugin.version,
    dir: plugin.dir,
    get dataDir() { // read when asked, so the data dir the process runs with decides (tests point ORACLE_DATA_DIR at a temp dir)
      const dir = join(dataRoot ?? (process.env.ORACLE_DATA_DIR?.trim() || ORACLE_DATA_DIR), 'plugins', plugin.name);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      return dir;
    },
  };
}

export type LogSink = (level: 'info' | 'warn' | 'error', line: string) => void;
const stderrSink: LogSink = (level, line) => { (level === 'info' ? console.error : console[level])(line); }; // stdout is the MCP stdio channel

/** `[plugin:<name>] [<request id>] message {fields}` on stderr; the request id is the one in X-Request-Id when the call came over HTTP. */
export function createHostLog(plugin: string, request?: Request, sink: LogSink = stderrSink): HostLog {
  const write = (level: 'info' | 'warn' | 'error') => (msg: string, fields?: object) => {
    const id = request ? requestIdFor(request) : '-';
    sink(level, `[plugin:${plugin}] [${id}] ${msg}${fields ? ` ${JSON.stringify(fields)}` : ''}`);
  };
  return { info: write('info'), warn: write('warn'), error: write('error') };
}

/** The table of notes, as core names it: only there is a row closed. A table of the plugin's own has the same row numbers for other things. */
const NOTES = new Set(['d', 'oracle_documents']);
const hostWhere = (alias = 'd') => { const own = tenantSql(alias); return NOTES.has(alias) ? { ...own, clause: `${own.clause}${openRows(sqlite, alias)}` } : own; };
export const createHostTenant = (): HostTenant => ({ id: activeTenantId, current: currentTenantId, where: hostWhere, dataPath: tenantDataPath });

/** The session value of the `oracle_session` cookie, decoded the way Elysia's `cookie[...]` hands it to core's own guards. */
function sessionCookie(request: Request): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0 || part.slice(0, at).trim() !== SESSION_COOKIE_NAME) continue;
    const raw = part.slice(at + 1).trim().replace(/^"(.*)"$/, '$1');
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return undefined;
}

/** The check `src/routes/feed`, `settings` and `vault` made before they answered: `isAuthenticated` of `routes/auth/session.ts`. */
export const createHostAuth = (): HostAuth => ({
  isAuthenticated: (request) => isAuthenticated(undefined, request, sessionCookie(request)),
  registerPeerToken, revokePeer,
});

/** `plugin:<name>:<key>` in the `settings` table, JSON in the value, so a plugin keeps numbers and objects. `null` deletes. */
export function createHostSettings(plugin: string): HostSettings {
  const row = (key: string) => `plugin:${plugin}:${key}`;
  return {
    get: (key) => {
      const raw = getSetting(row(key));
      if (raw === null) return null;
      try { return JSON.parse(raw) as HostJson; } catch { return null; }
    },
    set: (key, value) => setSetting(row(key), value === null ? null : JSON.stringify(value)),
  };
}

/** Same calls, same rules as oracle_menu and oracle_menu_set (src/tools/menu.ts → /api/menu/nav). */
export function createHostMenu(plugin: string, canWrite: boolean): HostMenu {
  const parse = (res: { content: Array<{ text: string }>; isError?: boolean }) => {
    const text = res.content[0]?.text ?? '';
    if (res.isError) throw new Error(text || 'menu call failed');
    try { return JSON.parse(text) as unknown; } catch { return text; }
  };
  return {
    get: async () => parse(await (await import('@/tools/menu.ts')).handleMenu()),
    set: async (sections) => {
      if (!canWrite) throw new Error(`plugin ${plugin} cannot set the menu: add "host": { "write": ["menu"] } to its plugin.json`);
      return parse(await (await import('@/tools/menu.ts')).handleMenuSet({ sections }));
    },
  };
}
