/**
 * MCP door to POST /api/plugins/catalog-switch (src/catalog/switch.ts): many plugins on or off in one call. Like
 * ./plugins.ts it sends the request to the same route in-process when embedded; in HTTP-proxy mode mcp-rest-map
 * forwards it. One plugin with settings or reset stays oracle_plugin_set.
 */
import type { ToolResponse } from './types.ts';
import { servedRuntimeOptions } from '../plugins/served-runtime.ts';

type Handle = { handle(request: Request): Promise<Response> };
let routes: Handle | null = null;

async function switchApi(): Promise<Handle> {
  if (!routes) {
    const [{ Elysia }, route] = await Promise.all([import('elysia'), import('../routes/plugins/catalog-switch.ts')]);
    routes = new Elysia().use(route.default.with(servedRuntimeOptions));
  }
  return routes;
}

export const pluginSwitchToolDef = {
  name: 'oracle_plugin_switch',
  description: 'Turn many plugins on or off in one call. enabled = true / false, and either names = the plugins, or all = true (every plugin) with except = the ones to leave as they are. Required plugins (search, knowledge, dashboard, admin, viz-data) are skipped when turning off, never refused. A plugin others still need is refused unless force = true, but one whose dependents are switched off in the same call goes off too. Returns changed, unchanged, skipped, refused, alsoOff / alsoOn. Settings and reset of one plugin: oracle_plugin_set. Same as POST /api/plugins/catalog-switch.',
  inputSchema: {
    type: 'object',
    properties: {
      enabled: { type: 'boolean', description: 'true = on, false = off' },
      names: { type: 'array', items: { type: 'string' }, description: 'the plugins, e.g. ["canvas", "signal"]' },
      all: { type: 'boolean', description: 'true: every plugin (use except to keep some as they are)' },
      except: { type: 'array', items: { type: 'string' }, description: 'with all: the plugins to leave as they are, e.g. ["brain-view", "views"]' },
      force: { type: 'boolean', description: 'true: turn off even plugins that others still need' },
    },
    required: ['enabled'],
  },
};

export async function handlePluginSwitch(input: unknown): Promise<ToolResponse> {
  const api = await switchApi();
  const res = await api.handle(new Request('http://arra.local/api/plugins/catalog-switch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(typeof input === 'object' && input !== null ? input : {}),
  }));
  const text = await res.text();
  return { content: [{ type: 'text', text }], ...(res.ok ? {} : { isError: true }) };
}
