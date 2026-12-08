/**
 * POST /api/plugins/uninstall { name }: move an installed plugin's folder to <install dir>/.removed/ (nothing is
 * deleted) and forget its switch and settings (src/catalog/install.ts). Built-in plugins are turned off instead.
 * A plugin that others on depend on is refused (409, `dependents` lists them) unless `force: true` (#3162).
 * The MCP tool oracle_plugin_uninstall answers the same.
 */
import { t } from 'elysia';
import { uninstallPlugin } from '@/catalog/install.ts';
import { route } from '../route.ts';
import { reloadRuntime, type InstallRouteOptions } from './install.ts';

export default route('POST /api/plugins/uninstall', (app, path, options: InstallRouteOptions = {}) => app.post(path, async ({ body, set }) => {
  const result = uninstallPlugin(body?.name, { force: body?.force });
  if (!result.ok) {
    set.status = result.status;
    return { error: result.error, ...(result.dependents ? { dependents: result.dependents } : {}) };
  }
  return { ...result, ...(await reloadRuntime(options)) };
}, {
  body: t.Optional(t.Object({ name: t.Optional(t.Unknown()), force: t.Optional(t.Unknown()) })),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Uninstall a plugin (its folder moves to .removed)' },
}));
