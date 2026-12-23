/**
 * What a refusal names for a route that takes the master token: the arra-cli command and the MCP tool that send it there, where there is one.
 * `tool`: over stdio, the MCP client starts `arra mcp` itself and the token is in that process's environment.
 */
export interface Way { cli?: string; tool?: string }

const WAYS: ReadonlyArray<[route: RegExp, way: Way]> = [
  [/^POST indexer\/reindex$/, { cli: 'reindex' }],
  [/^POST vault\/sync$/, { cli: 'vault sync' }],
  [/^POST menu\/source$/, { cli: 'menu gist-url' }], [/^DELETE menu\/source$/, { cli: 'menu gist-clear' }], [/^POST menu\/reload$/, { cli: 'menu gist-reload' }],
  [/^POST plugins\/install$/, { tool: 'oracle_plugin_install' }], [/^POST plugins\/uninstall$/, { tool: 'oracle_plugin_uninstall' }],
  [/^\w+ plugins\/indexes(\/.*)?$/, { cli: 'plugin index', tool: 'oracle_plugin_index' }],
  [/^POST plugins\/catalog-switch$/, { tool: 'oracle_plugin_switch' }], [/^\w+ plugins\/(catalog\/[^/]+|[^/]+\/(state|toggle))$/, { tool: 'oracle_plugin_set' }],
  [/^POST arra\/(snapshot\/[^/]+)$/, { cli: 'snapshot', tool: 'oracle_vault' }], [/^POST arra\/sync$/, { cli: 'sync', tool: 'oracle_vault' }], [/^POST arra\/share$/, { cli: 'share', tool: 'oracle_vault' }], [/^POST arra\/vault$/, { tool: 'oracle_vault' }],
  [/^POST arra\/join$/, { cli: 'join', tool: 'oracle_hub' }], [/^POST arra\/hub(\/\w+)?$/, { cli: 'hub', tool: 'oracle_hub' }], [/^POST arra\/hubs\/leave$/, { cli: 'hubs --leave', tool: 'oracle_hub' }],
  [/^POST arra\/retire$/, { cli: 'retire', tool: 'oracle_hub' }], [/^\w+ arra\/discover$/, { cli: 'discover', tool: 'oracle_hub' }],
  [/^\w+ vector\/embedders\/.+$/, { cli: 'vector embedders', tool: 'oracle_vector_set' }], [/^\w+ vector\/config(\/.+)?$/, { cli: 'vector-config', tool: 'oracle_vector_set' }],
];

/** The path a route is named by in the lists of login-writes.ts, `METHOD path`: without /api, /v1 and a last slash, lower case. */
export const routeName = (request: Request): string =>
  `${request.method.toUpperCase()} ${new URL(request.url).pathname.toLowerCase().replace(/^\/api\/(v1\/)?/, '').replace(/\/+$/, '')}`;

export const wayOf = (name: string): Way => WAYS.find(([route]) => route.test(name))?.[1] ?? {};

/** ` Send it ...`: the ways that exist for this request. The header always works. */
export function howToSend(request: Request): string {
  const { cli, tool } = wayOf(routeName(request));
  const ways = [cli && `arra-cli ${cli} on that machine`, tool && `the tool ${tool} of a stdio MCP client`].filter(Boolean);
  return `${ways.length ? ` With ORACLE_MCP_HTTP_TOKEN in its environment: ${ways.join(', or ')}. Or send` : ' Send'} the request with "Authorization: Bearer" and the token. Studio sends none.`;
}
