import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { Elysia } from 'elysia';
import { eq, type SQL } from 'drizzle-orm';
import { isPrivateSpace, notPrivateSql } from './private-spaces.ts';
import { canonicalSpaceId, spaceSql } from './space-id.ts';
import { tenantDirSegment } from './space-dir.ts';
import { withTokenMark } from './private-token-mark.ts'; import { catchUpAfter } from '../vector/private-catch-up.ts';

export const TENANT_HEADER = 'X-Oracle-Tenant';
export const TENANT_TOKEN_HEADER = 'X-Oracle-Tenant-Token';
export const LEGACY_TENANT_HEADER = 'X-Tenant-ID';
export const ORG_HEADER = 'X-Org-Id';
export const TENANT_API_KEY_HEADER = 'X-API-Key';
const TENANT_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const RESERVED_TENANT_KEYS = new Set(['constructor', 'prototype']);
const TENANT_ID_HEADERS = [TENANT_HEADER, LEGACY_TENANT_HEADER, ORG_HEADER] as const;

export const DEFAULT_TENANT_ID = 'default';
/** X-Oracle-Tenant: * = read every space (#3299). Gated by src/middleware/all-spaces.ts; never a tenant id. */
export const ALL_SPACES = '*';
type TenantContext = { tenantId?: string; allSpaces?: boolean };
type Refusal = (request: Request) => Response | null;
type ProjectColumn = { project: unknown };
type FetchHandler = (request: Request) => Response | Promise<Response>;
type TenantTokenMap = Record<string, string>;
type TokenEntry = [string, unknown];

const tenantStore = new AsyncLocalStorage<TenantContext>();
const tenants = new WeakMap<Request, string | undefined>();

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function parseTenantTokens(raw = process.env.ORACLE_TENANT_TOKENS ?? ''): TenantTokenMap {
  const value = raw.trim();
  if (!value) return {};
  if (value.startsWith('{')) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('object expected');
      return tokenMapFromEntries(Object.entries(parsed));
    } catch {
      throw new Error('invalid tenant token config');
    }
  }
  return tokenMapFromEntries(value.split(',').map((entry) => {
    const [tenant, ...tokenParts] = entry.split('=');
    return [tenant.trim(), tokenParts.join('=').trim()];
  }));
}

export function parseTenantApiKeys(raw = process.env.ORACLE_TENANT_API_KEYS ?? ''): TenantTokenMap {
  return parseTenantTokens(raw);
}

function bearerToken(headers: Headers): string {
  const value = headers.get('authorization') ?? '';
  return value.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
}

function tokenMapFromEntries(entries: TokenEntry[]): TenantTokenMap {
  const map: TenantTokenMap = {};
  for (const [rawTenant, rawToken] of entries) {
    const tenant = canonicalSpaceId(rawTenant); // one entry per space, whatever case the config spells it in (#3388)
    const token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!tenant && !token) continue;
    if (!tenant || !token || (tenant !== '*' && !isValidTenantId(tenant))) throw new Error('invalid tenant token config');
    if (Object.hasOwn(map, tenant) && map[tenant] !== token) throw new Error('invalid tenant token config: one space is listed twice');
    map[tenant] = token;
  }
  return map;
}

export function isValidTenantId(tenantId: string): boolean {
  return TENANT_PATTERN.test(tenantId) && !RESERVED_TENANT_KEYS.has(tenantId.toLowerCase());
}

function tenantIdFromApiKey(headers: Headers, apiKeys?: TenantTokenMap): string | undefined {
  const actual = headers.get(TENANT_API_KEY_HEADER)?.trim() || bearerToken(headers);
  if (!actual) return undefined;
  for (const [tenantId, expected] of Object.entries(apiKeys ?? parseTenantApiKeys())) {
    if (tenantId === '*') continue;
    if (expected && safeEqual(actual, expected)) {
      if (!isValidTenantId(tenantId)) throw new Error('invalid tenant id');
      return tenantId;
    }
  }
  return undefined;
}

function tenantIdFromTenantHeaders(headers: Headers): string | undefined {
  let resolved: string | undefined;
  for (const header of TENANT_ID_HEADERS) {
    const raw = headers.get(header)?.trim();
    if (!raw) continue;
    if (!isValidTenantId(raw)) throw new Error('invalid tenant id');
    const tenant = canonicalSpaceId(raw); // Blue, BLUE and blue are the one space `blue` (#3388)
    if (resolved && resolved !== tenant) throw new Error('conflicting tenant headers');
    resolved = tenant;
  }
  return resolved;
}

export function tenantIdFromHeaders(headers: Headers): string | undefined {
  const explicitTenant = tenantIdFromTenantHeaders(headers);
  const keyTenant = tenantIdFromApiKey(headers);
  if (explicitTenant && keyTenant && explicitTenant !== keyTenant) {
    throw new Error('conflicting tenant credentials');
  }
  return explicitTenant ?? keyTenant;
}

/** No tenant (no header) is not checked here. Such a request is served as the default tenant (#3313) and must show the
 *  default tenant's token where one is set: the fetch layer checks that (src/middleware/default-tenant.ts, #3316). */
export function validateTenantToken(headers: Headers, rawTenantId: string | undefined, tokens = parseTenantTokens()): void {
  if (!rawTenantId) return;
  const tenantId = canonicalSpaceId(rawTenantId); // a stored id in another case answers to its space's own token (#3388)
  // A private space fails closed: only its OWN token entry opens it, never '*' (#3374).
  if (isPrivateSpace(tenantId) && !tokens[tenantId]) throw new Error(`private space "${tenantId}" has no token configured (ORACLE_TENANT_TOKENS)`);
  const expected = tokens[tenantId] ?? tokens['*'];
  if (!expected) return;
  const actual = headers.get(TENANT_TOKEN_HEADER)?.trim() ?? '';
  if (!actual) throw new Error('tenant token required');
  if (!safeEqual(actual, expected)) throw new Error('invalid tenant token');
}

export function rememberTenant(request: Request, tenantId: string | undefined): void {
  tenants.set(request, tenantId);
}

/** The request asks for every space at once (X-Oracle-Tenant: *). */
export function asksAllSpaces(headers: Headers): boolean {
  return headers.get(TENANT_HEADER)?.trim() === ALL_SPACES;
}

/** True inside a request the all-spaces gate let through: no tenant, and the read covers every tenant. */
export function allSpacesActive(): boolean {
  return tenantStore.getStore()?.allSpaces === true;
}

export function tenantIdFor(request: Request): string | undefined {
  // Fail closed: the marker means "no tenant" only inside a request the gate already let through.
  if (asksAllSpaces(request.headers)) {
    if (allSpacesActive()) return undefined;
    throw new Error('X-Oracle-Tenant: * (all spaces) is not accepted here');
  }
  const tenantId = tenantIdFromHeaders(request.headers);
  validateTenantToken(request.headers, tenantId);
  if (!tenants.has(request) || tenants.get(request) !== tenantId) rememberTenant(request, tenantId);
  return tenantId;
}

export function currentTenantId(): string | undefined {
  return tenantStore.getStore()?.tenantId;
}

export function activeTenantId(): string {
  return currentTenantId() ?? DEFAULT_TENANT_ID;
}

export function tenantIdForWrite(): string {
  return activeTenantId();
}

/** The tenant a READ is scoped to (#3313): the request's tenant, else the default tenant, never "every tenant".
 *  undefined only inside an all-spaces read the gate (src/middleware/all-spaces.ts, #3312) let through. */
export function readTenantId(): string | undefined {
  return allSpacesActive() ? undefined : activeTenantId();
}

export function tenantSql(alias = 'd'): { clause: string; params: string[] } {
  const tenantId = readTenantId();
  if (!tenantId) return notPrivateSql(alias);
  const space = spaceSql(`${alias}.tenant_id`, tenantId); // the canonical id, plus spellings an earlier build stored (#3388)
  return { clause: `AND ${space.sql}`, params: space.params };
}

export function withTenantWhere(where?: Record<string, any>): Record<string, any> | undefined {
  const tenantId = readTenantId();
  return tenantId ? { ...(where ?? {}), tenant_id: tenantId } : where;
}

function safeTenantSegment(tenantId: string): string {
  return canonicalSpaceId(tenantId).replace(/[^a-z0-9._:-]/g, '_');
}

/** `<dir>/tenants/<space>/<name>`: one directory per space on every file system (#3388, see space-dir.ts). */
export function tenantDataPath(basePath: string): string {
  const tenantId = currentTenantId();
  if (!tenantId) return basePath;
  const root = path.join(path.dirname(basePath), 'tenants'), name = path.basename(basePath);
  return path.join(root, tenantDirSegment(root, safeTenantSegment(tenantId), name), name);
}

/** The one place a tenant context starts: every caller's id (header, token, CLI env, a stored row) becomes canonical here. */
export function runWithTenant<T>(tenantId: string | undefined, callback: () => T): T {
  return tenantStore.run({ tenantId: tenantId ? canonicalSpaceId(tenantId) : undefined }, callback);
}

export function tenantProjectWhere<T extends ProjectColumn>(table: T): SQL | undefined {
  const tenantId = currentTenantId();
  return tenantId ? eq(table.project as never, tenantId) : undefined;
}

export function createTenantMiddleware() {
  return new Elysia({ name: 'tenant-context' })
    .derive({ as: 'global' }, function tenantDerive({ request, set }) {
      try {
        const tenantId = tenantIdFor(request);
        if (tenantId) set.headers[TENANT_HEADER] = tenantId;
        return { tenantId };
      } catch (error) {
        set.status = 400;
        return { tenantId: undefined, tenantError: error instanceof Error ? error.message : String(error) };
      }
    })
    .onBeforeHandle({ as: 'global' }, function tenantOnBeforeHandle({ tenantError }) {
      if (tenantError) return { error: tenantError };
    })
    .onRequest(function tenantOnRequest({ request }) {
      try {
        tenantIdFor(request);
      } catch {
        // derive returns the structured 400 tenant error response.
      }
    });
}

const refuseAllSpaces: Refusal = () => Response.json({ success: false, error: 'X-Oracle-Tenant: * (all spaces) is not accepted here' }, { status: 400 });

/** `allSpaces` decides an all-spaces request (null = let it through); without one the marker is refused. */
export function createTenantFetch(next: FetchHandler, allSpaces: Refusal = refuseAllSpaces): FetchHandler {
  return (request) => {
    if (asksAllSpaces(request.headers)) {
      const refused = allSpaces(request);
      return refused ?? tenantStore.run({ allSpaces: true }, () => next(request));
    }
    try {
      const tenantId = tenantIdFor(request);
      return runWithTenant(tenantId, () => withTokenMark(tenantId, request.headers, () => catchUpAfter(tenantId, request.headers, () => next(request))));
    } catch (error) {
      return Response.json({ success: false, error: error instanceof Error ? error.message : String(error) }, { status: 400 });
    }
  };
}
