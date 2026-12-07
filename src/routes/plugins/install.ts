/**
 * POST /api/plugins/install { source: "owner/repo", ref?, enable? }: clone a GitHub plugin into the install dir
 * (src/catalog/install.ts). It starts off unless enable: true; the runtime reloads so it shows at once. The MCP
 * tool oracle_plugin_install answers the same.
 */
import { t } from 'elysia';
import { installPlugin } from '../../catalog/install.ts';
import type { UnifiedRuntime } from '../../plugins/unified-loader.ts';
import type { UnifiedRuntimeRef } from '../../plugins/runtime-routes.ts';
import { route } from '../route.ts';

export interface InstallRouteOptions { runtimeRef?: UnifiedRuntimeRef<Pick<UnifiedRuntime, 'reload'>> }

export async function reloadRuntime(options: InstallRouteOptions): Promise<{ reloaded: boolean; reloadError?: string }> {
  const runtime = options.runtimeRef?.current;
  if (!runtime) return { reloaded: false };
  try {
    await runtime.reload();
    return { reloaded: true };
  } catch (error) {
    return { reloaded: false, reloadError: error instanceof Error ? error.message : String(error) };
  }
}

export default route('POST /api/plugins/install', (app, path, options: InstallRouteOptions = {}) => app.post(path, async ({ body, set }) => {
  const result = await installPlugin(body ?? {});
  if (!result.ok) {
    set.status = result.status;
    return { error: result.error };
  }
  return { ...result, ...(await reloadRuntime(options)), next: result.enabled ? undefined : `turn it on with oracle_plugin_set { name: "${result.name}", enabled: true }` };
}, {
  body: t.Optional(t.Object({ source: t.Optional(t.Unknown()), ref: t.Optional(t.Unknown()), enable: t.Optional(t.Unknown()) })),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Install a plugin from GitHub (starts off unless enable: true)' },
}));
