/** What /api/arra/search (search.ts), /api/arra/read (read.ts) and the MCP dispatch share — #3110 step 3. */

import { sqlite } from '../../db/index.ts';
import { groupedSearch, readLocal } from '../../arra/search.ts';
import { failed } from './guard.ts';

/** Remote fallback for ids this arra does not hold; filled in by the hub client. */
export type RemoteReader = (id: string) => Promise<Record<string, unknown> | null>;
let remoteReader: RemoteReader | null = null;
export function setRemoteReader(reader: RemoteReader | null): void { remoteReader = reader; }

export async function readDoc(id: string) {
  const local = readLocal(sqlite, id);
  if (local) return { ok: true, from: 'local', doc: local };
  const remote = remoteReader ? await remoteReader(id) : null;
  if (remote) return { ok: true, from: 'hub', doc: remote };
  throw new Error(`no document ${id} here${remoteReader ? ' or on a joined hub' : ''}`);
}

export async function searchAction(q: string, limit?: number) {
  return { ok: true, ...(await groupedSearch(sqlite, q, limit ?? 10)) };
}
