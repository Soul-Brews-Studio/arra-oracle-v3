import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// The Graph tab picks its documents with an index walk. With COALESCE(tenant_id, 'default') it sorted all 524k
// documents on the server thread, 9.1 s, and every other request waited (2026-12-07). A migrated database, so the plan
// is the one a real arra gets.
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-graph-plan-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;

const dbMod = await import('../../db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const { GRAPH_ROWS_SQL, graphQuery } = await import('../graph.ts');

function plan(source: string | undefined): string {
  const { where, params } = graphQuery(source, 'default');
  return (dbMod.sqlite.prepare(`EXPLAIN QUERY PLAN ${GRAPH_ROWS_SQL(where)}`).all(...params, 150) as Array<{ detail: string }>)
    .map((row) => row.detail).join(' | ');
}

afterAll(() => {
  dbMod.closeDb();
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.dir], ['ORACLE_DB_PATH', saved.db]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(root, { recursive: true, force: true });
});

test('every source picks its newest documents by walking idx_documents_tenant_indexed, never by sorting every row', () => {
  for (const source of [undefined, 'self', 'hub:soul-brews']) {
    const detail = plan(source);
    expect([source, detail]).toEqual([source, expect.stringContaining('USING INDEX idx_documents_tenant_indexed (tenant_id=?)')]);
    expect(detail).not.toContain('TEMP B-TREE FOR ORDER BY');
  }
});
