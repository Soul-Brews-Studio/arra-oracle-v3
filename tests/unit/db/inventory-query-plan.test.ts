import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// The worker's document counts must read indexes, not every row. On a 524k-document index MAX(indexed_at) walked
// every row (8.5 s cold), and the first /api/stats after a restart waits for the worker (2026-12-07).
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-inventory-plan-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const { NEWEST_INDEXED_SQL, sourceCountsSql, spaceCountsSql } = await import('@/db/document-inventory.ts');
const { laneFor } = await import('@/db/background-count.ts');

function plan(sql: string, ...args: string[]): string {
  return (dbMod.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args) as Array<{ detail: string }>)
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

test("a tenant's newest indexed time is a seek on idx_documents_tenant_indexed", () => {
  expect(plan(NEWEST_INDEXED_SQL.tenant, 'default')).toContain('COVERING INDEX idx_documents_tenant_indexed (tenant_id=?)');
});

test('the newest indexed time across tenants reads that index alone', () => {
  expect(plan(NEWEST_INDEXED_SQL.all)).toContain('SCAN oracle_documents USING COVERING INDEX idx_documents_tenant_indexed');
});

// The header's space switcher asks on every page load. Reading the rows for their origin took 11.3 s cold, and Bun
// closed the first request after a restart before the count came back (2026-12-07).
test("the header's per-source counts read one covering index, never the document rows", () => {
  expect(plan(sourceCountsSql(), 'default')).toContain('COVERING INDEX idx_documents_live_tenant_origin_type (superseded_by=? AND tenant_id=?)');
});

test("this machine's space counts read the same index", () => {
  expect(plan(spaceCountsSql('self'), 'default')).toContain('COVERING INDEX idx_documents_live_tenant_origin_type (superseded_by=? AND tenant_id=?)');
  expect(plan(spaceCountsSql('hub:white'), 'default', 'hub:white')).toContain('COVERING INDEX idx_documents_live_tenant_origin_type (superseded_by=? AND tenant_id=? AND origin=?)');
  expect(plan(spaceCountsSql('self', '', false))).toContain('COVERING INDEX idx_documents_live_tenant_origin_type (superseded_by=?)');
});

// A worker answers one message at a time: a quick count queued behind the 56 s concept scan made /api/stats wait
// until Bun closed the idle connection.
test('the counts behind /api/stats and the summary never share a worker with a scan', () => {
  for (const kind of ['documentInventory', 'spaceCounts', 'sourceCounts', 'documentStats'] as const) expect(laneFor(kind)).toBe('count');
  for (const kind of ['dashboardConcepts', 'entityCoverage', 'oracleActivity'] as const) expect(laneFor(kind)).toBe('scan');
  expect(laneFor('map3dBody')).toBe('map3d');
});
