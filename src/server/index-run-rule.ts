/**
 * Who may start an index run or a vault sync over the server's roots. A run reads every project under a root into one space, so for the
 * default space it is an admin act (store-admin.ts: the master token, an admin login, or the open local server). A named
 * space's run over its OWN projects (#3388) is that space's: its caller shows the space's token or API key, or is an admin.
 * Asked by POST /api/indexer/reindex, POST /api/indexer/vaults/ingest and POST /api/vault/sync.
 */
import { DEFAULT_TENANT_ID, TENANT_API_KEY_HEADER, TENANT_TOKEN_HEADER, parseTenantApiKeys, parseTenantTokens, safeEqual, validateTenantToken } from '@/middleware/tenant.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { bearerOf } from '@/connect/identity.ts';
import { storeAdminDenied, type StoreAdminDenial } from './store-admin.ts';

type Env = Record<string, string | undefined>;

/** The caller shows the token or the API key this space is configured with. A space without one has nothing to show. */
export function showsSpaceCredential(headers: Headers, rawSpace: string, env: Env = process.env): boolean {
  const space = canonicalSpaceId(rawSpace);
  try {
    const tokens = parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? '');
    if (headers.get(TENANT_TOKEN_HEADER)?.trim() && (tokens[space] ?? tokens['*'])) { validateTenantToken(headers, space, tokens); return true; }
  } catch { /* not this space's token */ }
  try {
    const expected = parseTenantApiKeys(env.ORACLE_TENANT_API_KEYS ?? '')[space];
    return !!expected && [headers.get(TENANT_API_KEY_HEADER)?.trim(), bearerOf(headers)].some((given) => !!given && safeEqual(given, expected));
  } catch { return false; }
}

/** Null when this request may start the run for `space`; else the status and the message to answer with. */
export function indexRunDenied(request: Request, space: string, env: Env = process.env): StoreAdminDenial | null {
  const denied = storeAdminDenied(request, env, 'POST');
  if (!denied) return null;
  if (canonicalSpaceId(space) === DEFAULT_TENANT_ID) return { status: denied.status, error: `A run over this server's projects is for admins. ${denied.error}` };
  if (showsSpaceCredential(request.headers, space, env)) return null;
  return { status: denied.status, error: `A run for the space "${space}" needs that space's own token, or an admin. ${denied.error}` };
}
