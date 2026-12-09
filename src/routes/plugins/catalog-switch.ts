/**
 * POST /api/plugins/catalog-switch: turn many plugins on or off at once ({ enabled, names } or { enabled, all: true,
 * except }). Every plugin goes through the same setPlugin as POST /api/plugins/catalog/:name (src/catalog/switch.ts):
 * required plugins are skipped when turning off, a plugin others still need is refused unless force. The installed
 * plugins' runtime reloads once, at the end. The MCP tool oracle_plugin_switch answers the same.
 */
import { t } from 'elysia';
import { switchPlugins } from '@/catalog/switch.ts';
import type { UnifiedRuntime } from '@/plugins/unified-loader.ts';
import type { UnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { route } from '../route.ts';

export interface CatalogSwitchRouteOptions {
  runtimeRef?: UnifiedRuntimeRef<Pick<UnifiedRuntime, 'reload'>>;
}

export default route('POST /api/plugins/catalog-switch', (app, path, options: CatalogSwitchRouteOptions = {}) => app.post(path, async ({ body, set }) => {
  const result = switchPlugins(body ?? {});
  if (!result.ok) {
    set.status = result.status;
    const { ok: _ok, status: _status, ...answer } = result;
    return answer;
  }
  const { ok: _ok, installedChanged, ...answer } = result;
  const runtime = options.runtimeRef?.current;
  if (!installedChanged || !runtime) return { ok: true, ...answer, reloaded: false };
  try {
    await runtime.reload();
    return { ok: true, ...answer, reloaded: true };
  } catch (error) {
    return { ok: true, ...answer, reloaded: false, reloadError: error instanceof Error ? error.message : String(error) };
  }
}, {
  body: t.Optional(t.Object({ enabled: t.Optional(t.Unknown()), names: t.Optional(t.Unknown()), all: t.Optional(t.Unknown()), except: t.Optional(t.Unknown()), force: t.Optional(t.Unknown()) })),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Turn many plugins on or off at once' },
}));
