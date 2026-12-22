// The tier routes behind one gate (#3432): a tier's `tool` and its description reach every space's agents, so a request that adds or
// changes one needs a store admin (src/server/store-admin.ts). Every other tier edit stays as it was, and so does Studio's unchanged
// round trip. The MCP tier tools call routes.gen.ts in-process, outside this gate: src/mcp/member-policy.ts judges those callers.
import { Elysia } from 'elysia';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { currentTiers } from '@/tiers/api.ts';
import { applyTierPatch } from '@/tiers/patch.ts';
import { publishesTool } from '@/tiers/tools.ts';
import type { Tier } from '@/tiers/types.ts';
import { validateTiers } from '@/tiers/validate.ts';
import tierRouteList from './routes.gen.ts';

/** The list this request would save, or null when it saves no list (the route itself answers a bad one). */
function wantedTiers(method: string, key: string | undefined, body: unknown, now: ReturnType<typeof currentTiers>): Tier[] | null {
  const sent = (body ?? {}) as Record<string, unknown>;
  if (method === 'PATCH' && key !== undefined) {
    const result = applyTierPatch(now.tiers, now.views, { ...sent, key });
    return result.ok ? result.tiers : null;
  }
  if (method !== 'PUT' || sent.tiers === undefined) return null;
  const result = validateTiers(sent.tiers);
  return result.ok ? result.tiers : null;
}

export function createTierRoutes(env?: Record<string, string | undefined>) {
  return new Elysia()
    .onBeforeHandle(({ request, params, body, set }) => {
      const method = request.method.toUpperCase();
      if (method !== 'PUT' && method !== 'PATCH') return;
      const now = currentTiers();
      const next = wantedTiers(method, (params as { key?: string } | undefined)?.key, body, now);
      if (!next || !publishesTool(next, now.tiers)) return;
      const denied = storeAdminDenied(request, env ?? process.env);
      if (denied) return denyStoreAdmin(request, set, denied);
    })
    .use(tierRouteList);
}

export const tierRoutes = createTierRoutes();
