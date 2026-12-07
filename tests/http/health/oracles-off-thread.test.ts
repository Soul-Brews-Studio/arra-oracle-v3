import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { like } from 'drizzle-orm';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// GET /api/oracles and /api/health's FTS line must not count documents on the server's own connection. After a restart
// /api/oracles grouped 524k documents for 26 s and /api/health counted for 9.5 s on the one server thread, so the
// Studio's /map document took 15 s and the badge said offline (2026-12-07). Here the server connection throws on any
// document count, so the numbers can only have come from the count worker.
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, worker: process.env.ORACLE_COUNT_WORKER };
const root = join(tmpdir(), `arra-oracles-off-thread-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;
delete process.env.ORACLE_COUNT_WORKER;

const dbMod = await import('../../../src/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const tenantMod = await import('../../../src/middleware/tenant.ts');
const { default: oraclesRoute } = await import('../../../src/routes/health/oracles.ts');
const { cachedFtsCounts } = await import('../../../src/db/fts-counts.ts');

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = Date.now();
([['learning', true], ['learning', true], ['retro', false]] as const).forEach(([type, inFts], i) => {
  const id = `off-thread-${i}-${stamp}`;
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId: tenantMod.DEFAULT_TENANT_ID, type, sourceFile: `ψ/memory/off-thread-${i}.md`, concepts: '[]',
    createdAt: now, updatedAt: now, indexedAt: now, project: `off-thread-${stamp}`, createdBy: 'off-thread-test',
  }).run();
  if (inFts) dbMod.sqlite.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `# ${id}`, '');
});

// From here on, the server connection refuses to count documents.
const original = { query: dbMod.sqlite.query, prepare: dbMod.sqlite.prepare };
function refuseDocumentCounts<F extends (sql: string, ...rest: never[]) => unknown>(run: F): F {
  return ((sql: string, ...rest: never[]) => {
    if (/count\s*\(|select\s+distinct/i.test(sql) && /oracle_documents|oracle_fts/i.test(sql)) {
      throw new Error(`document count on the server thread: ${sql.replace(/\s+/g, ' ').slice(0, 100)}`);
    }
    return run(sql, ...rest);
  }) as F;
}
dbMod.sqlite.query = refuseDocumentCounts(original.query);
dbMod.sqlite.prepare = refuseDocumentCounts(original.prepare);

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

afterAll(() => {
  dbMod.sqlite.query = original.query;
  dbMod.sqlite.prepare = original.prepare;
  dbMod.db.delete(dbMod.oracleDocuments).where(like(dbMod.oracleDocuments.id, `%${stamp}%`)).run();
  dbMod.closeDb();
  restore('ORACLE_DATA_DIR', saved.dir);
  restore('ORACLE_DB_PATH', saved.db);
  restore('ORACLE_COUNT_WORKER', saved.worker);
  rmSync(root, { recursive: true, force: true });
});

test('GET /api/oracles lists projects grouped on the worker, not on the server thread', async () => {
  const app = new Elysia().use(oraclesRoute);
  const response = await app.handle(new Request('http://local/api/oracles?hours=24'));
  expect(response.status).toBe(200);
  const json = await response.json() as Record<string, any>;
  const body = json.data ?? json;
  expect(body.counting).toBeUndefined();
  expect(body.projects).toContainEqual(expect.objectContaining({ project: `off-thread-${stamp}`, docs: 3, types: 2 }));
});

test('the health FTS counts come from the worker: counting first, then the numbers', async () => {
  const first = cachedFtsCounts();
  expect(first.counting).toBe(true);
  let counts = first;
  for (let i = 0; i < 100 && counts.counting; i++) { await Bun.sleep(20); counts = cachedFtsCounts(); }
  expect(counts).toEqual({ documents: 3, indexed: 2 });
});
