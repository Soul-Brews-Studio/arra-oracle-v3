/**
 * POST /api/plugins/install { source: "owner/repo", ref?, enable? }: clone a GitHub plugin into the install dir
 * (src/catalog/install.ts). It starts off unless enable: true; the runtime reloads so it shows at once. Plugins it
 * depends on that are not installed are installed first from the plugin indexes and listed under `added` (#3162).
 * The MCP tool oracle_plugin_install answers the same.
 */
import { t } from 'elysia';
import { installPlugin } from '@/catalog/install.ts';
import type { UnifiedRuntime } from '@/plugins/unified-loader.ts';
import type { UnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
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
  const next = result.enabled ? undefined : `turn it on with oracle_plugin_set { name: "${result.name}", enabled: true }${result.added.length ? ` (and what it needs: ${result.added.map((plugin) => plugin.name).join(', ')})` : ''}`;
  const off = result.off.length ? `${result.off.join(', ')} ${result.off.length === 1 ? 'is' : 'are'} installed but off: ${result.name} stays degraded until ${result.off.length === 1 ? 'it is' : 'they are'} turned on` : undefined;
  return { ...result, ...(await reloadRuntime(options)), next, ...(off ? { warning: off } : {}) };
}, {
  body: t.Optional(t.Object({ source: t.Optional(t.Unknown()), ref: t.Optional(t.Unknown()), enable: t.Optional(t.Unknown()) })),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Install a plugin from GitHub (starts off unless enable: true)' },
}));
