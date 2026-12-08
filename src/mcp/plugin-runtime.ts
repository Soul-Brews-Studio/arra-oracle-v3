import { sqlite } from '../db/index.ts';
import { PLUGIN_DB_PROXY_MODE, type PluginDbContext } from '../plugins/plugin-db.ts';
import { createUnifiedRuntimeRef, type UnifiedRuntimeRef } from '../plugins/runtime-routes.ts';
import { defaultUnifiedPluginDirs, loadUnifiedPlugins, type UnifiedLoaderOptions, type UnifiedRuntime } from '../plugins/unified-loader.ts';
import { watchPluginManifests, type PluginManifestWatcher } from '../plugins/watcher.ts';
import { syncPluginVectorEngines } from '../plugins/vector-engine-registration.ts';

export type PluginRuntimeWatch = typeof watchPluginManifests | false;

export interface McpPluginRuntimeOptions extends UnifiedLoaderOptions {
  runtime?: UnifiedRuntime | Promise<UnifiedRuntime>;
  runtimeRef?: UnifiedRuntimeRef<UnifiedRuntime>;
  watch?: PluginRuntimeWatch;
  /** ORACLE_API is set: every tool is proxied to the server, so this process must never open the local SQLite file. */
  proxyMode?: boolean;
}

export interface McpPluginRuntime {
  ready: Promise<UnifiedRuntime>;
  current: () => Promise<UnifiedRuntime>;
  close: () => void;
}

export function createMcpPluginRuntime(options: McpPluginRuntimeOptions = {}): McpPluginRuntime {
  const dirs = options.dirs ?? defaultUnifiedPluginDirs();
  // The stdio process never migrates: it checks the ledger the server wrote (plugin-db.ts, #3132). In proxy mode it has no database
  // context at all (touching `sqlite` here would create the file) and a plugin that needs one answers PLUGIN_DB_PROXY_MODE.
  const pluginDb: PluginDbContext | undefined = options.proxyMode ? undefined : { sqlite, migrate: false };
  const dbUnavailable = options.proxyMode ? PLUGIN_DB_PROXY_MODE : undefined;
  let ref = options.runtimeRef;
  let watcher: PluginManifestWatcher | null = null;
  // This process builds its own vector stores, so it registers the plugins' vectorEngines itself (the server does the same in server.ts).
  const onVectorEngines: UnifiedLoaderOptions['onVectorEngines'] = (engines) => { syncPluginVectorEngines(engines, { warn: options.warn }); };
  const ready = Promise.resolve(options.runtime ?? options.runtimeRef?.current ?? loadUnifiedPlugins({ dirs, warn: options.warn, timeoutMs: options.timeoutMs, onVectorEngines, db: pluginDb, dbUnavailable }))
    .then((runtime) => {
      if (runtime.vectorEngines) onVectorEngines(runtime.vectorEngines);
      ref ??= createUnifiedRuntimeRef(runtime);
      return runtime;
    });
  const current = async () => ref?.current ?? await ready;

  const explicitWatch = typeof options.watch === 'function';
  if ((explicitWatch || (!options.runtime && !options.runtimeRef)) && options.watch !== false && process.env.ARRA_PLUGIN_HOT_RELOAD !== '0') {
    const watch = options.watch ?? watchPluginManifests;
    watcher = watch({
      dirs,
      warn: options.warn,
      timeoutMs: options.timeoutMs,
      onVectorEngines,
      db: pluginDb,
      dbUnavailable,
      onReload: async (next) => {
        const previous = await current();
        await previous.stop('reload');
        await next.init();
        ref ??= createUnifiedRuntimeRef(next);
        ref.current = next;
      },
    });
  }

  return { ready, current, close: () => watcher?.close() };
}
