// The plugin lists these loader tests run against. They used to come from src/server/plugin/builtin.ts, a second
// list of the built-in routes that no server mounted; the server's list is src/extensions/index.ts now.
import { Elysia } from 'elysia';
import type { ServerPlugin } from '../plugin/types.ts';

export function apiManifestExamplePlugin(): ServerPlugin {
  return {
    name: 'plugin-api-example',
    tier: 'extra',
    enabled: false,
    seedMenu: false,
    api: { path: '/api/plugin-example', methods: ['GET'] },
    routes: () => new Elysia().get('/', () => ({ ok: true, plugin: 'plugin-api-example', mountedBy: 'server-plugin-api-manifest' })),
  };
}

/** Core search, learn and stats; a standard gateway; opt-in federation and the api-manifest example. */
export async function testServerPlugins(): Promise<ServerPlugin[]> {
  const { createRoutes: createHealthRoutes } = await import('../../routes/health/routes.gen.ts');
  const { default: searchRoutes } = await import('../../routes/search/routes.gen.ts');
  const { knowledgeRoutes } = await import('../../routes/knowledge/index.ts');
  const { default: federationRoutes } = await import('../../routes/federation/routes.gen.ts');
  return [
    { name: 'gateway', tier: 'standard', seedMenu: false, routes: () => new Elysia().get('/api/gateway-test', () => ({ ok: true })) },
    { name: 'federation', tier: 'extra', seedMenu: false, enabled: false, routes: () => federationRoutes },
    apiManifestExamplePlugin(),
    { name: 'health', tier: 'core', routes: () => createHealthRoutes() },
    { name: 'search', tier: 'core', routes: () => searchRoutes },
    { name: 'knowledge', tier: 'core', routes: () => knowledgeRoutes },
  ];
}
