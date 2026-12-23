import { codeStartedBy } from '@/catalog/turn-on.ts';
import { loginPluginRefusal } from '@/server/login-writes.ts';
import { t } from 'elysia';
import { route } from '../route.ts';
import type { UnifiedRuntime } from '@/plugins/unified-loader.ts';
import type { UnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { sanitizePluginName } from './model.ts';
import { forgetPluginChoice } from '@/catalog/state.ts';
import { forgetInstalledScan } from '@/catalog/installed.ts';
import { readCatalog } from '@/catalog/catalog.ts';
import { neededBy } from '@/catalog/dependents.ts';
import { readPluginEnabled, pluginNameOf, writePluginEnabled } from './manifest-state.ts';

type ToggleRuntime = Pick<UnifiedRuntime, 'mcpTools' | 'reload' | 'dirs'>;

export interface PluginToggleRouteOptions {
  runtime?: ToggleRuntime;
  runtimeRef?: UnifiedRuntimeRef<ToggleRuntime>;
}

type ToggleBody = { enabled?: boolean; force?: boolean } | undefined;

function mcpToolNames(runtime: Pick<UnifiedRuntime, 'mcpTools'>, plugin: string): string[] {
  return runtime.mcpTools
    .filter((tool) => tool.plugin === plugin)
    .map((tool) => tool.name)
    .sort();
}

export default route('POST /api/plugins/:name/toggle', (app, path, options: PluginToggleRouteOptions = {}) => {
  return app.post(
    path,
    async ({ params, body, request, set }) => {
      const runtime = options.runtimeRef?.current ?? options.runtime;
      if (!runtime) {
        set.status = 503;
        return { ok: false, error: 'plugin runtime unavailable' };
      }
      const requested = (body as ToggleBody)?.enabled;
      const current = readPluginEnabled(params.name, runtime.dirs);
      const nextEnabled = requested ?? !(current ?? true);
      const refused = loginPluginRefusal(request, () => codeStartedBy([{ name: pluginNameOf(params.name, runtime.dirs), choice: { enabled: nextEnabled } }]));
      if (refused) {
        set.status = 403;
        return { ok: false, error: refused };
      }
      const needed = nextEnabled === false && current !== false ? neededBy(params.name, readCatalog(), 'turning it off', (body as ToggleBody)?.force) : null; // #3162
      if (needed) {
        set.status = needed.status;
        return { ok: false, error: needed.error, dependents: needed.dependents };
      }
      const result = writePluginEnabled(params.name, nextEnabled, runtime.dirs);
      if (!result) {
        set.status = 404;
        return { ok: false, error: 'plugin manifest not found', name: sanitizePluginName(params.name) };
      }
      if (!result.byChoice) forgetPluginChoice(result.name, 'enabled'); // plugin.json decides again (src/catalog/state.ts)
      forgetInstalledScan();
      try {
        await runtime.reload();
      } catch (error) {
        set.status = 500;
        return {
          ok: false,
          plugin: result.name,
          enabled: result.enabled,
          error: 'plugin runtime reload failed',
          message: error instanceof Error ? error.message : String(error),
        };
      }
      const mcpTools = mcpToolNames(runtime, result.name);
      return { ok: true, plugin: result.name, enabled: result.enabled, reloaded: true, mcpTools, mcpToolCount: mcpTools.length };
    },
    {
      params: t.Object({ name: t.String({ minLength: 1 }) }),
      body: t.Optional(t.Object({ enabled: t.Optional(t.Boolean()), force: t.Optional(t.Boolean()) })),
      detail: { tags: ['plugins'], summary: 'Enable or disable a plugin and reload runtime MCP tools (turning off one that others need takes force: true)' },
    },
  );
});
