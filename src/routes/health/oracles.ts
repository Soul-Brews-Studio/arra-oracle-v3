import { t } from 'elysia';
import { oracleActivity } from '@/db/cached-inventory.ts';
import { currentTenantId, readTenantId } from '@/middleware/tenant.ts';
import { withEnvelope } from '../response-envelope.ts';
import { route } from '../route.ts';

function oraclesQuerySchema() {
  return t.Object({ hours: t.Optional(t.String()) });
}

function oraclesResponseSchema() {
  const identity = t.Object({
    oracle_name: t.String(),
    source: t.String(),
    last_seen: t.Nullable(t.Union([t.String(), t.Number()])),
    actions: t.Number(),
  });
  const project = t.Object({
    project: t.String(),
    docs: t.Number(),
    types: t.Number(),
    last_indexed: t.Nullable(t.Union([t.String(), t.Number()])),
  });
  return t.Object({
    identities: t.Array(identity),
    projects: t.Array(project),
    total_projects: t.Number(),
    total_identities: t.Number(),
    window_hours: t.Number(),
    tenant: t.Optional(t.Object({
      id: t.String(),
      scope: t.String(),
    })),
    cached_at: t.String(),
    counting: t.Optional(t.Boolean()),
  });
}

interface OraclesResponse {
  identities: Array<{
    oracle_name: string;
    source: string;
    last_seen: string | number | null;
    actions: number;
  }>;
  projects: Array<{
    project: string;
    docs: number;
    types: number;
    last_indexed: string | number | null;
  }>;
  total_projects: number;
  total_identities: number;
  window_hours: number;
  tenant?: { id: string; scope: string };
  cached_at: string;
  counting?: boolean;
}

function emptyActivity(hours: number, tenantId: string | null | undefined): OraclesResponse {
  return {
    identities: [], projects: [], total_projects: 0, total_identities: 0, window_hours: hours,
    tenant: tenantId ? { id: tenantId, scope: 'tenant_id' } : undefined, cached_at: new Date().toISOString(),
  };
}

let oracleCache: { data: OraclesResponse; ts: number; key: string } | null = null;

export default route('GET /api/oracles', (app, path) => {
  return app.get(path, async ({ query }) => {
    const parsed = parseInt(query.hours ?? '168');
    const hours = Number.isFinite(parsed) ? parsed : 168;
    const now = Date.now();
    const tenantId = currentTenantId(); // shown in the reply only when the request named a tenant
    const scope = readTenantId(); // no header reads the default tenant only (#3313); undefined only for all-spaces
    const cacheKey = `${scope ?? '*'}:${hours}`;
    if (oracleCache && oracleCache.key === cacheKey && (now - oracleCache.ts) < 60_000) return oracleCache.data;

    // Off the server thread (src/db/oracle-activity.ts): 26 s cold on a 524k-document index held every request.
    const activity = await Promise.race([oracleActivity(scope ?? null, hours).catch(() => undefined), Bun.sleep(2_000).then(() => undefined)]);
    if (!activity) return { ...emptyActivity(hours, tenantId), counting: true };
    const { identities, projects } = activity;
    const result: OraclesResponse = {
      identities,
      projects,
      total_projects: projects.length,
      total_identities: identities.length,
      window_hours: hours,
      tenant: tenantId ? { id: tenantId, scope: 'tenant_id' } : undefined,
      cached_at: new Date().toISOString(),
    };
    oracleCache = { data: result, ts: now, key: cacheKey };
    return result;
  }, {
    query: oraclesQuerySchema(),
    response: withEnvelope(oraclesResponseSchema()),
    detail: {
      tags: ['health'],
      menu: { group: 'hidden' },
      description: 'Returns active oracle identities and project activity aggregates scoped by query window.',
      summary: 'Oracle identities + project activity',
    },
  });
});
