// The tier routes as the server mounts them (#3432): the two write routes ask for a store admin when a request adds or
// changes a tier's tool (./tool-admin.ts). The MCP tier tools call routes.gen.ts in-process, without that option:
// src/mcp/member-policy.ts judges those callers.
import { createRoutes } from './routes.gen.ts';

export function createTierRoutes(env?: Record<string, string | undefined>) {
  return createRoutes({ toolAdmin: { env } });
}

export const tierRoutes = createTierRoutes();
