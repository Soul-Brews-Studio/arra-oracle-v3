// GET /api/audit scope tests (#3388): a temp database, audit rows written for three spaces (one private) and a row from before
// migration 0061 (no space), the audit route behind the real tenant-fetch layer. Master token and tenant tokens are set, so
// "admin" means the master Bearer, as in production.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-audit-scope-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.ORACLE_PRIVATE_SPACES = 'relic';
process.env.ORACLE_TENANT_TOKENS = 'blue=tok-blue,relic=tok-relic,default=tok-default';
process.env.ORACLE_MCP_HTTP_TOKEN = 'master-secret';

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: routes } = await import('@/routes/audit/routes.gen.ts');
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');

const add = dbMod.sqlite.prepare('INSERT INTO audit_log (who, what, "when", request_id, tenant_id) VALUES (?, ?, ?, ?, ?)');
add.run('http', 'insert into "settings" ("key") values (?)', 1, 'req-default', 'default');
add.run('http', 'insert into "settings" ("key") values (?)', 2, 'req-blue', 'blue');
add.run('http', 'insert into "settings" ("key") values (?)', 3, 'req-relic', 'relic');
add.run('http', 'insert into "settings" ("key") values (?)', 4, 'req-old', null);

const handler = FETCH_WRAPS['tenant-fetch']((request) => routes.handle(request));
export async function ask(headers: Record<string, string>) {
  const res = await handler(new Request('http://local/api/audit', { headers }));
  return { status: res.status, body: await res.json() as any };
}
export const ids = (body: any): string[] => (body.entries ?? []).map((e: any) => e.requestId).sort();
export const clear = () => { dbMod.closeDb(); dbMod.resetDefaultDatabaseForTests(':memory:'); rmSync(root, { recursive: true, force: true }); };
