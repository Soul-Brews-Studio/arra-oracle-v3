/**
 * In proxy mode the stdio process runs plugin tools itself but has no database, so it asks the server which plugins are on
 * (GET /api/plugins/catalog) before each tool list and each plugin tool call. A server that does not answer changes nothing: the last
 * answer stands, and before the first one plugin.json decides. A plugin the server does not have follows its plugin.json too.
 */
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { proxyRest } from './http-proxy.ts';
import { tenantIdFromMcpArgs } from './tenant.ts';

const WAIT_MS = 3_000;

export function serverSwitch(baseUrl: string, warn: (message: string) => void = () => {}) {
  let said = new Map<string, boolean>();
  let warned: string | undefined;
  return {
    isOn: (name: string, manifestEnabled: boolean): boolean => said.get(name) ?? manifestEnabled,
    async ask(): Promise<void> {
      let why = 'it did not answer';
      try {
        // tools/list runs in no tenant: ask as the space this process is pinned to, or a named space's token is refused (as tier-tools.ts)
        const space = currentTenantId() ?? tenantIdFromMcpArgs({});
        const { ok, status, payload } = await runWithTenant(space, () => proxyRest(baseUrl, 'GET', '/api/plugins/catalog', undefined, AbortSignal.timeout(WAIT_MS)));
        const plugins = (payload as { plugins?: Array<{ name?: unknown; enabled?: unknown }> } | null)?.plugins;
        if (!ok || !Array.isArray(plugins) || !plugins.length || plugins.some((plugin) => typeof plugin?.name !== 'string')) {
          why = ok ? 'its answer holds no plugin list' : `HTTP ${status}${status === 400 || status === 401 ? ': the token or the space this process sends is refused' : ''}`;
          throw new Error(why);
        }
        said = new Map(plugins.map(({ name, enabled }) => [name as string, enabled !== false]));
        warned = undefined;
      } catch {
        if (warned !== why) warn(`[Plugins] the server did not say which plugins are switched on (${why}); keeping the last known state`);
        warned = why;
      }
    },
  };
}
