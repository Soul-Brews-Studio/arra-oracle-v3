/**
 * POST /api/plugins/catalog/:name: turn a plugin on or off ({ enabled }), change its settings ({ config }, null = back
 * to the default), or forget both ({ reset: true }). Checked first (src/catalog/catalog.ts setPlugin); a bad change
 * saves nothing. The header and the pages follow at once. An installed plugin's MCP tools and API follow at once too
 * (the unified runtime reloads); a built-in plugin's server routes and jobs follow at the next restart (`restart`).
 * Turning off a plugin that others on depend on is refused (409, `dependents` lists them) unless `force: true` (#3162).
 * The MCP tool oracle_plugin_set answers the same.
 */
import { codeStartedBy, textSettings } from '@/catalog/turn-on.ts';
import { loginPluginRefusal } from '@/server/login-writes.ts';
import { t } from 'elysia';
import { setPlugin } from '@/catalog/catalog.ts';
import type { UnifiedRuntime } from '@/plugins/unified-loader.ts';
import type { UnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { route } from '../route.ts';

export interface CatalogSetRouteOptions {
  runtimeRef?: UnifiedRuntimeRef<Pick<UnifiedRuntime, 'reload'>>;
}

export default route('POST /api/plugins/catalog/:name', (app, path, options: CatalogSetRouteOptions = {}) => app.post(path, async ({ params, body, request, set }) => {
  const input = body ?? {};
  const choice = input.reset === true ? null : typeof input.enabled === 'boolean' ? { enabled: input.enabled } : {};
  const refused = loginPluginRefusal(request, () => codeStartedBy([{ name: params.name, choice }]), () => textSettings(params.name, input.config));
  if (refused) { set.status = 403; return { error: refused }; }
  const result = setPlugin(params.name, input);
  if (!result.ok) {
    set.status = result.status;
    return { error: result.error, ...(result.dependents ? { dependents: result.dependents } : {}) };
  }
  const switched = input.enabled !== undefined || input.reset === true;
  const { plugin, alsoOff, alsoOn } = result;
  const answer = { ok: true, plugin, alsoOff, alsoOn, ...(switched && plugin.restartToApply ? { restart: 'its routes and jobs follow at the next restart' } : {}) };
  const runtime = options.runtimeRef?.current;
  if (!switched || plugin.source === 'builtin' || !runtime) return { ...answer, reloaded: false };
  try {
    await runtime.reload();
    return { ...answer, reloaded: true };
  } catch (error) {
    return { ...answer, reloaded: false, reloadError: error instanceof Error ? error.message : String(error) };
  }
}, {
  params: t.Object({ name: t.String({ minLength: 1 }) }),
  body: t.Optional(t.Object({ name: t.Optional(t.String()), enabled: t.Optional(t.Unknown()), config: t.Optional(t.Unknown()), reset: t.Optional(t.Unknown()), force: t.Optional(t.Unknown()) })),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Turn a plugin on or off, change its settings, or reset it' },
}));
