import { privateSpaces } from '../middleware/private-spaces.ts';
import type { GatewayConfig } from './config.ts';
import { HealthRegistry } from './health.ts';
import { loadHooks } from './hooks.ts';
import { compileRoutes, matchRoute, type CompiledRoute } from './matcher.ts';

export interface GatewayState {
  config: GatewayConfig;
  compiled: CompiledRoute[];
  hooks: ReturnType<typeof loadHooks>;
  registry: HealthRegistry;
}

/**
 * An MCP call can name its space in the tool arguments, which the gateway does not read, so while ORACLE_PRIVATE_SPACES
 * names a space no route proxies /mcp: the local /mcp answers it (#3436). The other routes of the config stay as written.
 */
function keepMcpLocal(routes: CompiledRoute[]): CompiledRoute[] {
  if (privateSpaces().size === 0) return routes;
  const off = ['/mcp', '/mcp/'].map((path) => matchRoute(path, routes)).find((match) => match && match.service !== 'local');
  if (off) console.warn(`[Gateway] route "${off.pattern}" -> "${off.service}" is off for /mcp: ORACLE_PRIVATE_SPACES is set and an MCP call can name a private space in its arguments`);
  return [...compileRoutes([{ match: '/mcp/**', service: 'local' }]), ...routes];
}

/** A path that is /mcp or below it once decoded, with doubled slashes collapsed and case dropped: a misspelt /mcp carries the same call. */
export function isMcpPath(pathname: string): boolean {
  let path = pathname;
  try { path = decodeURIComponent(pathname); } catch { return true; } // unreadable: keep it home
  path = path.replace(/\/+/g, '/').toLowerCase();
  return path === '/mcp' || path.startsWith('/mcp/');
}

export function createGatewayState(config: GatewayConfig): GatewayState {
  const compiled = keepMcpLocal(compileRoutes(config.routes));
  const hooks = loadHooks(config.hooks);
  const registry = new HealthRegistry();
  try {
    registry.start(config.services);
    return { config, compiled, hooks, registry };
  } catch (error) {
    registry.stop();
    throw error;
  }
}

export function describeGatewayState(state: GatewayState): string {
  const hookCount =
    state.hooks.onRequest.length + state.hooks.onResponse.length + state.hooks.onError.length;
  return (
    `${state.config.routes.length} route(s), ${Object.keys(state.config.services).length} service(s)` +
    (hookCount > 0 ? `, ${hookCount} hook(s)` : '')
  );
}
