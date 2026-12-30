/** GET /api/search over the who-said-it notes (tests/_support/who-said-seed.ts) in a temp data dir; keyword mode. */
import path from 'node:path';
import { seedWhoSaid } from '@tests/_support/who-said-seed.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('who-said-http-');
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = path.join(dir, 'oracle.db');
const { sqlite } = await import('@/db/index.ts');
seedWhoSaid(sqlite);
const { default: routes } = await import('@/routes/search/routes.gen.ts');

export async function search(params = '') {
  const res = await routes.handle(new Request(`http://local/api/search?q=numbat&limit=20&mode=fts&${params}`));
  const body = await res.json() as any;
  const hits: any[] = body.results ?? [];
  return { status: res.status, body, ids: hits.map((h) => h.id).sort(), hit: (id: string) => hits.find((h) => h.id === id) };
}

export { sqlite };
