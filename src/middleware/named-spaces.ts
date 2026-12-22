/**
 * The named spaces of this server (#3388): ONE definition for every layer that asks "is there a space besides default?".
 *
 * A named space is one this server knows by configuration or by a stored row:
 *   - an entry in ORACLE_TENANT_TOKENS,
 *   - an entry in ORACLE_TENANT_API_KEYS,
 *   - a row in the `tenants` table (any status: a disabled space still owns what it owns),
 *   - an entry in ORACLE_PRIVATE_SPACES.
 * Never the default space, never `*`. Ids are canonical (trimmed, lowercased: src/middleware/space-id.ts).
 *
 * Fails closed: a token or key config that does not parse, or a `tenants` table that cannot be read, gives
 * `complete: false`, and `namedSpacesExist` then answers true. Only a table that is not there yet counts as "no rows",
 * so a new single-user server has no named space and reads, indexes and writes what it always did.
 */
import { sqlite } from '../db/index.ts';
import { privateSpaces } from './private-spaces.ts';
import { canonicalSpaceId } from './space-id.ts';
import { DEFAULT_TENANT_ID, parseTenantApiKeys, parseTenantTokens } from './tenant.ts';

type Env = Record<string, string | undefined>;

export interface NamedSpaces {
  /** Canonical ids of every named space that could be read. */
  ids: Set<string>;
  /** False when some source could not be read: the list may be short, so treat the server as having named spaces. */
  complete: boolean;
}

/** Ids in the `tenants` table. A missing table is an empty list; any other failure is thrown to the caller. */
export function storedSpaceIds(): string[] {
  try {
    return (sqlite.prepare('SELECT id FROM tenants').all() as Array<{ id: string }>).map((row) => row.id);
  } catch (error) {
    if (/no such table/i.test(String((error as Error)?.message ?? error))) return [];
    throw error;
  }
}

/** Every named space this server knows, and whether every source answered. */
export function namedSpaces(env: Env = process.env, stored: () => string[] = storedSpaceIds): NamedSpaces {
  const ids = new Set<string>();
  let complete = true;
  const take = (read: () => Iterable<string>) => {
    try { for (const id of read()) ids.add(canonicalSpaceId(String(id))); } catch { complete = false; }
  };
  take(() => privateSpaces(env.ORACLE_PRIVATE_SPACES ?? ''));
  take(() => Object.keys(parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? '')));
  take(() => Object.keys(parseTenantApiKeys(env.ORACLE_TENANT_API_KEYS ?? '')));
  take(stored);
  ids.delete(DEFAULT_TENANT_ID);
  ids.delete('*');
  ids.delete('');
  return { ids, complete };
}

/** Does this server have any space besides the default one? True as well when that cannot be told. */
export function namedSpacesExist(env: Env = process.env, stored: () => string[] = storedSpaceIds): boolean {
  const known = namedSpaces(env, stored);
  return !known.complete || known.ids.size > 0;
}

/** Is this id one of the server's named spaces? */
export function isNamedSpace(id: string | undefined, known: NamedSpaces = namedSpaces()): boolean {
  return !!id && known.ids.has(canonicalSpaceId(id));
}
