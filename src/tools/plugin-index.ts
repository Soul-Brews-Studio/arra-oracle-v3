/**
 * oracle_plugin_index: list, register and remove the plugin indexes (where `arra plugin search` and the Studio's
 * Available tab look), or switch the public default on or off. One tool, one request to POST /api/plugins/indexes/action
 * (src/routes/plugins/indexes-action.ts): embedded it goes to that route in-process, in HTTP-proxy mode mcp-rest-map
 * forwards it. A token is never accepted here, only the NAME of an environment variable.
 */
import type { ToolResponse } from './types.ts';

export const pluginIndexToolDef = {
  name: 'oracle_plugin_index',
  description: 'Plugin indexes (where available plugins are listed). action=list shows each (name, url, private, state, count); add needs name + url, and tokenEnv = the NAME of an environment variable, ARRA_PLUGIN_INDEX_TOKEN_<NAME>, holding a bearer token for a private index (the token value itself is never accepted); remove needs name; default needs include (true/false) for the public default index. Same as /api/plugins/indexes.',
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['list', 'add', 'remove', 'default'] },
      name: { type: 'string', description: 'index name, e.g. "fleet" (add, remove)' },
      url: { type: 'string', description: 'https URL of the index.json (add)' },
      tokenEnv: { type: 'string', description: 'NAME of the env variable with the bearer token, e.g. "ARRA_PLUGIN_INDEX_TOKEN_FLEET" (add, optional)' },
      include: { type: 'boolean', description: 'append the public default index? (default)' },
    },
    required: ['action'],
  },
};

export async function handlePluginIndex(input: unknown): Promise<ToolResponse> {
  const [{ Elysia }, action] = await Promise.all([import('elysia'), import('../routes/plugins/indexes-action.ts')]);
  const res = await new Elysia().use(action.default).handle(new Request('http://arra.local/api/plugins/indexes/action', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(typeof input === 'object' && input !== null ? input : {}),
  }));
  return { content: [{ type: 'text', text: await res.text() }], ...(res.ok ? {} : { isError: true }) };
}
