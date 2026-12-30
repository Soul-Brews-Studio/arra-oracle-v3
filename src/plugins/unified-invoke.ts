/** Running one plugin handler (split out of unified-loader.ts): import, host, config, timeout, abort signal. */
import { statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Elysia } from 'elysia';
import type { UnifiedApiRouteManifest } from './unified-manifest.ts';
import type { LoadedUnifiedPlugin } from './unified-discovery.ts';
import { notFoundResponse } from '../middleware/not-found.ts';
import { runPluginWithErrorContainment } from './error-containment.ts';
import { responseFromPluginResult, withPluginTimeout } from './plugin-result.ts';
import { pluginDbBlock, pluginHasNoLocalDb } from './plugin-db.ts';
import { readRawBody } from './raw-body.ts';
import { servingOwnSpace } from './own-space-fetch.ts';
import { createHost } from './sdk/host.ts';
import { mergedConfig } from './sdk/members.ts';

type JsonRecord = Record<string, unknown>;
type ElysiaApp = Elysia<any, any, any, any, any, any, any>;
export type LifecycleSource = 'init' | 'destroy';

export interface InvokeContext {
  source: 'api' | 'mcp' | 'cli' | 'server' | 'plugin' | LifecycleSource;
  plugin: string;
  args?: unknown[] | JsonRecord;
  request?: Request;
  params?: JsonRecord;
  query?: JsonRecord;
  body?: unknown;
  /** The request's bytes, untouched: only on a route with `rawBody: true` (src/plugins/raw-body.ts). */
  rawBody?: Uint8Array;
}

/** How a handler reaches another plugin (`host.plugins.call`): the runtime's own invoke, for a plugin it has loaded. */
export type PluginCaller = (from: LoadedUnifiedPlugin, target: string, handler: string, args: unknown) => Promise<unknown>;

const seenManifestMtime = new Map<string, number>();
const moduleCache = createRequire(import.meta.url).cache;
/**
 * The handler module's URL. Bun (1.4) keys its module cache by path and ignores `?query`, so a query cannot bust it;
 * what does is deleting the entry from `require.cache`. So: the first call just imports; once plugin.json changes
 * (what the watcher reacts to), the entry is evicted once and the next import reads the edited file. Only the entry
 * file is re-read: the plugin's own relative imports stay cached, and the old module stays in memory.
 */
function entryUrl(plugin: LoadedUnifiedPlugin): string {
  try {
    const mtime = statSync(join(plugin.dir, 'plugin.json')).mtimeMs;
    const seen = seenManifestMtime.get(plugin.entryPath);
    seenManifestMtime.set(plugin.entryPath, mtime);
    if (seen !== undefined && seen !== mtime) delete moduleCache[plugin.entryPath];
  } catch { /* no plugin.json to look at: import as before */ }
  return pathToFileURL(plugin.entryPath).href;
}

export async function invoke(plugin: LoadedUnifiedPlugin, handler: string | undefined, ctx: InvokeContext, timeoutMs: number, callPlugin?: PluginCaller) {
  if (!handler) return { ok: true, plugin: plugin.manifest.name, source: ctx.source };
  if (plugin.refused && ctx.source !== 'init' && ctx.source !== 'destroy') return { ok: false, status: 503, error: plugin.refused }; // degraded after its routes were built (#3162)
  const dbBlock = pluginDbBlock(plugin, ctx.source); if (dbBlock) return dbBlock; // plugin-owned tables not migrated (#3132)
  const result = await runPluginWithErrorContainment({
    plugin: plugin.manifest.name,
    phase: ctx.source === 'init' || ctx.source === 'destroy' ? ctx.source : 'runtime',
  }, async () => {
    const mod = await import(entryUrl(plugin));
    const fn = handler === 'default' ? mod.default : (mod[handler] ?? mod.default);
    if (typeof fn !== 'function') throw new Error(`handler not found: ${handler}`);
    const abort = new AbortController();
    const { name, version, config, depends, host: hostBlock, i18n } = plugin.manifest;
    const savedConfig = !pluginHasNoLocalDb(plugin); // proxy mode: the saved plugin_state lives in the local database, which that process never opens
    const host = createHost({ name, version, dir: plugin.dir, config, depends, host: hostBlock, savedConfig, i18n }, {
      request: ctx.request,
      signal: abort.signal,
      callPlugin: callPlugin && ((target, name, args) => callPlugin(plugin, target, name, args)),
    });
    try {
      return await withPluginTimeout(() => servingOwnSpace(name, () => fn({ ...ctx, config: mergedConfig({ name, config, savedConfig }), host, signal: abort.signal })), timeoutMs);
    } catch (error) { abort.abort(error); throw error; } // a timed-out handler can see it: `ctx.signal.aborted`
  });
  return result.ok ? result.value : { ok: false, error: result.error };
}

export function apiRoute(plugin: LoadedUnifiedPlugin, route: UnifiedApiRouteManifest, defaultTimeoutMs: number, callerOf?: (request: Request) => PluginCaller, isOn: () => boolean = () => true): ElysiaApp {
  const timeoutMs = route.timeoutMs ?? defaultTimeoutMs; // the route's own `timeoutMs` in plugin.json wins
  const app = new Elysia({ name: `unified:${plugin.manifest.name}:api:${route.path}` });
  const handle = async ({ request, params, query, body }: any) => {
    let rawBody: Uint8Array | undefined;
    if (route.rawBody) { // nothing has read the body (parse: 'none'): core reads the bytes, counted against the body limit
      const read = await readRawBody(request);
      if (read instanceof Response) return read;
      rawBody = read;
    }
    if (!isOn()) return Response.json(notFoundResponse(request), { status: 404 }); // switched off while the body was still coming in
    const result = await invoke(plugin, route.handler, {
      source: 'api',
      plugin: plugin.manifest.name,
      args: (body ?? query) as JsonRecord,
      request,
      params,
      query,
      body,
      ...(rawBody && { rawBody }),
    }, timeoutMs, callerOf?.(request));
    return responseFromPluginResult(result);
  };
  for (const method of route.methods?.length ? route.methods : ['GET']) {
    (app as any).route(method.toUpperCase(), route.path, handle, route.rawBody ? { parse: 'none' } : undefined);
  }
  return app;
}
