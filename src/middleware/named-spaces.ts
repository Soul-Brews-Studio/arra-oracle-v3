/**
 * Does this server have any space besides the default one (#3388)? A single-user server has none: no per-space token or API
 * key, no private space, no row in `tenants` but `default`, and no document or trace under another tenant_id. Then every vector
 * in its store is the default space's, whatever the store can or cannot say about one id.
 * Fails closed: a token config that does not parse counts as "has named spaces".
 */
import { DEFAULT_TENANT_ID, parseTenantApiKeys, parseTenantTokens } from './tenant.ts';
import { privateSpaces } from './private-spaces.ts';
import { everyTenantId } from './all-spaces.ts';

type Env = Record<string, string | undefined>;
const named = (map: Record<string, string>) => Object.keys(map).some((id) => id !== '*' && id.toLowerCase() !== DEFAULT_TENANT_ID);

export function namedSpacesExist(env: Env = process.env): boolean {
  try {
    if (privateSpaces(env.ORACLE_PRIVATE_SPACES ?? '').size > 0) return true;
    if (named(parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? '')) || named(parseTenantApiKeys(env.ORACLE_TENANT_API_KEYS ?? ''))) return true;
  } catch { return true; }
  return everyTenantId().some((id) => id.toLowerCase() !== DEFAULT_TENANT_ID);
}
