/** GET /api/search with the filter corpus (tests/_support/search-filters-seed.ts) in a temp data dir; keyword mode. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SEED, ids, seedDocuments, writeOwnerTypes } from '@tests/_support/search-filters-seed.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'search-filters-'));
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');
writeOwnerTypes(dir);
const { sqlite } = await import('@/db/index.ts');
seedDocuments(sqlite);
const { default: routes } = await import('@/routes/search/routes.gen.ts');

/** `params` is the filter part of the query string, e.g. `org=laris-co&type=finding`. */
export async function search(params: string, mode = 'fts'): Promise<{ status: number; ids: string[]; body: any }> {
  const res = await routes.handle(new Request(`http://local/api/search?q=quokka&limit=50&mode=${mode}&${params}`));
  const body = await res.json() as any;
  return { status: res.status, ids: ids(body.results ?? []), body };
}

export { SEED, sqlite };
