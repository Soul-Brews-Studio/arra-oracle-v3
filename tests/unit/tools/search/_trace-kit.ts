// Shared by the oracle_search trace tests: a temp default database (saveSearchTrace writes there) with one searchable note.
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { ToolContext } from '@/tools/types.ts';

const saved = { dataDir: process.env.ORACLE_DATA_DIR, dbPath: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-search-trace-${Date.now()}-${Math.random().toString(16).slice(2)}`);
mkdirSync(join(root, 'repo'), { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
export const { handleSearch } = await import('@/tools/search.ts');
export const tenantMod = await import('@/middleware/tenant.ts');
export const writeAccess = await import('@/mcp/write-access.ts');

const now = Date.now();
dbMod.db.insert(dbMod.oracleDocuments).values({
  id: 'trace-kit-doc', type: 'learning', sourceFile: 'ψ/memory/learnings/trace-kit.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
}).run();
dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('trace-kit-doc', 'zephyrine trace kit note', '');

export const ctx: ToolContext = {
  db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: join(root, 'repo'),
  vectorStore: { name: 'mock-vector' } as ToolContext['vectorStore'], vectorStatus: 'connected', version: 'test',
};

export const FOUND = 'zephyrine';
export const answer = (response: { content: Array<{ text: string }> }) => JSON.parse(response.content[0].text) as Record<string, any>;
export const traceRows = () => dbMod.db.select().from(dbMod.traceLog).all();

export function cleanup() {
  dbMod.closeDb();
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.dataDir], ['ORACLE_DB_PATH', saved.dbPath]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(root, { recursive: true, force: true });
}
