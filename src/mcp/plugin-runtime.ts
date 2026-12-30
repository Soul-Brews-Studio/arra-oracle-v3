import { pluginSwitch } from '../catalog/catalog.ts';
import { serverSwitch } from './server-switch.ts';
import { sqlite } from '../db/index.ts';
import { PLUGIN_DB_PROXY_MODE, type PluginDbContext } from '../plugins/plugin-db.ts';
import { createUnifiedRuntimeRef, type UnifiedRuntimeRef } from '../plugins/runtime-routes.ts';
import { defaultUnifiedPluginDirs, loadUnifiedPlugins, setUnifiedPluginSwitch, type UnifiedLoaderOptions, type UnifiedRuntime } from '../plugins/unified-loader.ts';
import { watchPluginManifests, type PluginManifestWatcher } from '../plugins/watcher.ts';

export type PluginRuntimeWatch = typeof watchPluginManifests | false;

export interface McpPluginRuntimeOptions extends UnifiedLoaderOptions {
  runtime?: UnifiedRuntime | Promise<UnifiedRuntime>;
  runtimeRef?: UnifiedRuntimeRef<UnifiedRuntime>;
  watch?: PluginRuntimeWatch;
  /** ORACLE_API is set: every tool is proxied to the server, so this process must never open the local SQLite file. */
  proxyMode?: boolean;
  /** The server of proxy mode: its switch decides which plugins answer here. */
  serverUrl?: string | null;
}

export interface McpPluginRuntime {
  ready: Promise<UnifiedRuntime>;
  /** `askSwitch` false: no plugin tool is wanted, so the server is not asked which plugins are on. */
  current: (askSwitch?: boolean) => Promise<UnifiedRuntime>;
  close: () => void;
}

export function createMcpPluginRuntime(options: McpPluginRuntimeOptions = {}): McpPluginRuntime {
  const dirs = options.dirs ?? defaultUnifiedPluginDirs();
  // The stdio process never migrates: it checks the ledger the server wrote (plugin-db.ts, #3132). In proxy mode it has no database
  // context at all (touching `sqlite` here would create the file) and a plugin that needs one answers PLUGIN_DB_PROXY_MODE.
  const pluginDb: PluginDbContext | undefined = options.proxyMode ? undefined : { sqlite, migrate: false };
  const dbUnavailable = options.proxyMode ? PLUGIN_DB_PROXY_MODE : undefined;
  // A runtime of its own follows the same switch as the server: the saved one in the local database, or in proxy mode what the server says.
  const own = !options.runtime && !options.runtimeRef;
  const asked = own && options.serverUrl ? serverSwitch(options.serverUrl, options.warn) : undefined;
  if (own && (asked || !options.proxyMode)) setUnifiedPluginSwitch(asked?.isOn ?? pluginSwitch);
  let ref = options.runtimeRef;
  let watcher: PluginManifestWatcher | null = null;
  const ready = Promise.resolve(options.runtime ?? options.runtimeRef?.current ?? loadUnifiedPlugins({ dirs, warn: options.warn, timeoutMs: options.timeoutMs, db: pluginDb, dbUnavailable }))
    .then((runtime) => {
      ref ??= createUnifiedRuntimeRef(runtime);
      return runtime;
    });
  // Asked after the folders are read: an answer that came first left a plugin that is off out of the runtime, and switching it on showed nothing.
  const current = async (askSwitch = true) => {
    const loaded = await ready;
    if (askSwitch) await asked?.ask();
    return ref?.current ?? loaded;
  };

  const explicitWatch = typeof options.watch === 'function';
  if ((explicitWatch || (!options.runtime && !options.runtimeRef)) && options.watch !== false && process.env.ARRA_PLUGIN_HOT_RELOAD !== '0') {
    const watch = options.watch ?? watchPluginManifests;
    watcher = watch({
      dirs,
      warn: options.warn,
      timeoutMs: options.timeoutMs,
      db: pluginDb,
      dbUnavailable,
      onReload: async (next) => {
        const previous = await current(false);
        await previous.stop('reload');
        await next.init();
        ref ??= createUnifiedRuntimeRef(next);
        ref.current = next;
      },
    });
  }

  return { ready, current, close: () => watcher?.close() };
}
