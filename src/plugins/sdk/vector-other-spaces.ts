/**
 * Can another space have written a vector to this server's store (#3388)? The question `host.vector` asks before it lets the
 * default space write a vector with no document row on a store that can prove nothing about one id.
 * First the server's one definition of a named space (src/middleware/named-spaces.ts: a token entry, an API-key entry, a
 * `tenants` row, a private-list entry). Then, wider, for vectors only: a row under another `tenant_id` in ANY table that has
 * that column (documents, traces, member tokens, ...: src/db/every-space-id.ts), because a space that can hold a member token
 * or a trace can send a request and so write a vector.
 * A space known only by vectors that have no document row is remembered too: `rememberNamedSpace` writes its `tenants` row
 * before its first such write. That is the table every space already gets a row in when its first document lands, so there
 * is no schema change, and from then on the server is not single-user for good, however large the vector store grows.
 * Fails closed: a config that does not parse or a database read that fails answers "yes".
 */
import type { Database } from 'bun:sqlite';
import { sqlite } from '@/db/index.ts';
import { everySpaceIdStored } from '@/db/every-space-id.ts';
import { namedSpacesExist } from '@/middleware/named-spaces.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';

type Env = Record<string, string | undefined>;
type Handle = Pick<Database, 'prepare'>;

export function otherSpacesExist(env: Env = process.env, db: Handle = sqlite): boolean {
  try {
    if (namedSpacesExist(env)) return true;
    return [...everySpaceIdStored(db)].some((id) => id !== DEFAULT_TENANT_ID);
  } catch { return true; }
}

/** Keep `id` as a space of this server (its `tenants` row). Throws when the row cannot be written: the caller then writes nothing. */
export function rememberNamedSpace(id: string, db: Handle = sqlite): void {
  const space = id.trim().toLowerCase();
  if (!space || space === DEFAULT_TENANT_ID || space === '*') return;
  if (db.prepare('SELECT 1 FROM tenants WHERE id = ?').get(space)) return;
  const now = Date.now();
  db.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)").run(space, space, now, now);
}
