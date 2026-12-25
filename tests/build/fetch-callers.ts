/**
 * Every file of ours that calls `fetch` itself, with what it asks. A request that may carry a token goes through `tokenFetch` (src/arra/loopback-base.ts)
 * and needs no line here. NO_TOKEN: no token of a server is on the request. OWN_RULE: one can be, and the file has a rule of its own, named here. PASSES_ON: a gateway.
 */
export const NO_TOKEN: Record<string, string> = {
  'src/ensure-server.ts': 'the health route of this machine',
  'src/plugins/loader.ts': 'the health route of a plugin server on this machine',
  'src/plugins/server-health.ts': 'the health route of a plugin server on this machine',
  'src/plugins/proxy-surface.ts': "a plugin's target, with what upstreamHeaders (src/plugins/upstream.ts) leaves: no token of this server",
  'src/plugins/unified-server.ts': "a plugin's own server, with what upstreamHeaders leaves",
  'src/plugins/arra/serve-cli.ts': 'the health route of this machine',
  'src/plugins/arra/vector-health-cli.ts': 'the vector health route, open',
  'src/server/reranker.ts': 'the reranker the owner set up',
  'src/search/llm-client.ts': 'the language model the owner set up',
  'src/search/vector-filter.ts': 'a function of its own with that name, no request',
  'src/arra/discover.ts': 'asks the machines of the tailnet whether they are a hub',
  'src/process-manager/HealthMonitor.ts': 'health, version and shutdown of a process on this machine',
  'src/menu/gist.ts': 'a public gist',
  'src/workers/canvas/render.ts': 'code of a page, run in the browser',
  'src/vector/embedding-backends.ts': 'an embedder service, which takes no token',
  'src/vector/private-embedder.ts': 'the embedder on this machine, which takes no token',
  'src/routes/indexer/config.ts': 'the model list of ollama on this machine',
  'src/gateway/health.ts': 'the health route of a gateway service',
  'cli/src/plugins/server/index.ts': 'shutdown of the server on this machine',
  'cli/src/commands/doctor.ts': 'health checks',
  'cli/src/commands/plugins-install.ts': 'a plugin package or manifest at the address the person typed',
  'tools/maw-plugin/mcp-client.ts': 'the MCP bridge of maw on this machine',
  'tools/maw-plugin/serve.ts': 'the health route of this machine',
  'scripts/bench-modules.ts': 'an embedder on this machine',
  'scripts/export-openapi.ts': 'the API description of a server the script started',
  'scripts/list-pages.ts': 'the menu, open',
  'scripts/mcp-from-openapi.ts': 'an API description',
  'scripts/openthai-fetch.ts': 'pypi.org',
  'scripts/psi-ane-index.ts': 'an embedder on this machine',
  'scripts/swagger-ui-files.ts': 'registry.npmjs.org',
};
export const OWN_RULE: Record<string, string> = {
  'src/plugins/own-space-fetch.ts': "a plugin's own call, passed on as it is or refused when it asks this server without naming the private space it serves; adds no token",
  'src/catalog/index-fetch.ts': "a private index's token: follows a redirect by hand, on the same origin only; asks askDirectly() for the proxy",
  'src/catalog/topic-search.ts': 'a GitHub token, always to https://api.github.com',
  'src/workers/canvas/index.ts': 'runs at Cloudflare: no environment proxy, no loopback',
  'workers/mcp/src/proxy.ts': 'runs at Cloudflare',
  'workers/federation/src/index.ts': 'runs at Cloudflare',
  'api/proxy.ts': 'runs at Vercel, to the server its settings name',
};
/** Passes a request on to another service. */
export const PASSES_ON: Record<string, string> = {
  'src/gateway/proxy.ts': "to a service named in the gateway's config",
};
/** Loads plugins and runs their code in its own process. Their own `fetch` may ask this machine with a token, so askThisMachineDirectly() comes first. */
export const ENTRIES: Record<string, RegExp> = {
  'src/server.ts': /function createStartedApp\(.*\{\s*\n\s*askThisMachineDirectly\(\)/, // the HTTP server, however it is started; its /mcp runs in the same process
  'src/index.ts': /function main\(\)[^{]*\{\s*askThisMachineDirectly\(\)/, // the stdio MCP server; bin/mcp.ts and `arra-oracle mcp` call this main()
  'cli/src/cli.ts': /function main\(\)[^{]*\{\s*askThisMachineDirectly\(\)/, // arra-cli: a plugin's command
  'src/own/app.ts': /function open\(\)[^{]*\{[\s\S]*?askThisMachineDirectly\(\);[\s\S]*?loadUnifiedPlugins\(/, // an arra of your own: the server's app inside the program, with no plugin folder
};
/** Where plugins get loaded, and the entries each file runs under. A new caller of a loader fails until it is here. */
export const LOADS_PLUGINS: Record<string, string[]> = {
  'src/server.ts': ['src/server.ts'],
  'src/mcp/plugin-runtime.ts': ['src/index.ts', 'src/server.ts'],
  'cli/src/plugin/loader.ts': ['cli/src/cli.ts'],
  'src/own/app.ts': ['src/own/app.ts'],
  'src/plugins/unified-loader.ts': ['src/server.ts', 'src/index.ts'],
};
