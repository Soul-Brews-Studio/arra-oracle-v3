import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-search-edge-'));
const stamp = `${Date.now()}${Math.random().toString(16).slice(2)}`;
const tenantId = `tenant-edge-${stamp}`;
const docId = `search-edge-${stamp}`;
const conceptDocId = `search-concepts-${stamp}`;
const compactDocId = `search-compact-${stamp}`;
const supersededDocId = `search-superseded-${stamp}`;
const successorDocId = `search-successor-${stamp}`;
const term = `edgeterm${stamp}`;
const conceptTerm = `conceptterm${stamp}`;
const compactTerm = `compactterm${stamp}`;
const supersedeTerm = `supersedeterm${stamp}`;
const supersededAt = Date.now() - 5000;

let dbModule: typeof import('@/db/index.ts');
let searchRoutes: { handle: (request: Request) => Response | Promise<Response> };
let createTenantFetch: typeof import('@/middleware/tenant.ts').createTenantFetch;
let tenantHeader: string;

beforeAll(async () => {
  process.env.ORACLE_DATA_DIR = tempRoot;
  process.env.ORACLE_DB_PATH = path.join(tempRoot, 'oracle.db');
  dbModule = await import('@/db/index.ts');
  dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  const tenant = await import('@/middleware/tenant.ts');
  createTenantFetch = tenant.createTenantFetch;
  tenantHeader = tenant.TENANT_HEADER;
  ({ default: searchRoutes } = await import('@/routes/search/routes.gen.ts'));

  const now = Date.now();
  dbModule.db.insert(dbModule.oracleDocuments).values({
    id: docId,
    tenantId,
    type: 'learning',
    sourceFile: 'ψ/shared/search-edge.md',
    concepts: JSON.stringify(['edge']),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    project: 'edge',
    createdBy: 'search-edge-test',
  }).run();
  dbModule.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)')
    .run(docId, `document with ${term}`, 'edge');
  dbModule.db.insert(dbModule.oracleDocuments).values({
    id: conceptDocId,
    tenantId,
    type: 'learning',
    sourceFile: 'ψ/shared/search-concepts.md',
    concepts: '"not-array"',
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    project: 'edge',
    createdBy: 'search-edge-test',
  }).run();
  dbModule.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)')
    .run(conceptDocId, `document with ${conceptTerm}`, 'edge');
  dbModule.db.insert(dbModule.oracleDocuments).values({
    id: compactDocId,
    tenantId,
    type: 'learning',
    sourceFile: 'ψ/shared/search-compact.md',
    concepts: JSON.stringify(['compact']),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    project: 'edge',
    createdBy: 'search-edge-test',
  }).run();
  dbModule.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)')
    .run(compactDocId, `background filler `.repeat(20) +
      `${compactTerm} compact-summary retrieval keeps a short evidence snippet. ` +
      `unrelated tail `.repeat(20), 'compact');
  dbModule.db.insert(dbModule.oracleDocuments).values([{
    id: supersededDocId,
    tenantId,
    type: 'learning',
    sourceFile: 'ψ/shared/search-superseded.md',
    concepts: JSON.stringify(['supersede']),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    project: 'edge',
    createdBy: 'search-edge-test',
    supersededBy: successorDocId,
    supersededAt,
    supersededReason: 'newer source of truth',
  }, {
    id: successorDocId,
    tenantId,
    type: 'learning',
    sourceFile: 'ψ/shared/search-successor.md',
    concepts: JSON.stringify(['supersede']),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    project: 'edge',
    createdBy: 'search-edge-test',
  }]).run();
  dbModule.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)')
    .run(supersededDocId, `legacy memory with ${supersedeTerm}`, 'supersede');
  dbModule.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)')
    .run(successorDocId, 'replacement memory without old token', 'supersede');
});

function request(route: string) {
  return createTenantFetch((req) => searchRoutes.handle(req))(new Request(`http://local${route}`, {
    headers: { [tenantHeader]: tenantId },
  }));
}

afterAll(() => {
  dbModule?.closeDb();
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

describe('search route edge cases', () => {
  test('GET /api/search rejects unknown search modes before hitting handlers', async () => {
    const res = await request(`/api/search?q=${term}&mode=nearest`);
    const body = await res.json() as { error: string };

    expect(res.status).toBe(400);
    expect(body.error).toContain('Invalid search mode');
  });

  test('GET /api/search quotes tenant FTS tokens that look like operators', async () => {
    const q = encodeURIComponent(`${term} OR (`);
    const res = await request(`/api/search?q=${q}&mode=fts`);
    const body = await res.json() as { results: Array<{ id: string }>; total: number; error?: string };

    expect(res.status).toBe(200);
    expect(body.error).toBeUndefined();
    expect(body.total).toBe(1);
    expect(body.results.map((item) => item.id)).toEqual([docId]);
  });

  test('GET /api/search normalizes mode and malformed concepts', async () => {
    const res = await request(`/api/search?q=${conceptTerm}&mode=%20FTS%20&limit=2abc`);
    const body = await res.json() as { results: Array<{ id: string; concepts: string[] }>; limit: number; total: number };

    expect(res.status).toBe(200);
    expect(body.limit).toBe(10);
    expect(body.total).toBe(1);
    expect(body.results).toEqual([expect.objectContaining({ id: conceptDocId, concepts: [] })]);
  });

  test('GET /api/search supports compact-summary retrieval payloads', async () => {
    const res = await request(`/api/search?q=${compactTerm}&mode=fts&retrieval=compact-summary`);
    const body = await res.json() as { results: Array<Record<string, any>>; metadata: Record<string, any> };

    expect(res.status).toBe(200);
    expect(body.results[0]).toMatchObject({ id: compactDocId, compact: true });
    expect(body.results[0].content).toContain(compactTerm);
    expect(body.results[0].content.length).toBeLessThanOrEqual(240);
    expect(body.metadata.retrieval.mode).toBe('compact-summary');
    expect(body.metadata.retrieval.savedContentChars).toBeGreaterThan(0);
  });

  test('GET /api/search rejects unknown retrieval modes', async () => {
    const res = await request(`/api/search?q=${term}&retrieval=tiny`);
    const body = await res.json() as { error: string };

    expect(res.status).toBe(400);
    expect(body.error).toContain('Invalid retrieval mode');
  });

  test('GET /api/search folds a superseded hit into its live successor as a chain (memory tiers: Superseded is searched as a trace)', async () => {
    const res = await request(`/api/search?q=${supersedeTerm}&mode=fts`);
    const body = await res.json() as { results: Array<Record<string, unknown>>; total: number; warnings?: string[] };

    expect(res.status).toBe(200);
    expect(body.total).toBe(1);
    expect(body.results[0]).toMatchObject({
      id: successorDocId,
      superseded: null,
      chain: [{ id: supersededDocId, superseded_at: new Date(supersededAt).toISOString(), reason: 'newer source of truth' }],
    });
    expect(body.warnings?.some((warning) => warning.includes('superseded by'))).toBeFalsy(); // the answer is the live note

    // tier=superseded asks for the old note itself, with its inline status and its chain
    const old = await (await request(`/api/search?q=${supersedeTerm}&mode=fts&tier=superseded`)).json() as { results: Array<Record<string, unknown>>; warnings?: string[] };
    expect(old.results[0]).toMatchObject({
      id: supersededDocId,
      superseded_by: successorDocId,
      superseded_at: new Date(supersededAt).toISOString(),
      superseded_reason: 'newer source of truth',
      superseded: { by: successorDocId, at: new Date(supersededAt).toISOString(), reason: 'newer source of truth' },
      chain: [{ id: supersededDocId }, { id: successorDocId, superseded_at: null }], // the superseded view's chain ends at the current note
    });
    expect(old.warnings).toContain(`result[1] superseded by ${successorDocId}: newer source of truth`);
  });

  test('GET /api/search marks non-superseded results with null status', async () => {
    const res = await request(`/api/search?q=${term}&mode=fts`);
    const body = await res.json() as { results: Array<Record<string, unknown>>; warnings?: string[] };

    expect(res.status).toBe(200);
    expect(body.results[0]).toMatchObject({ id: docId, superseded: null });
    expect(body.warnings?.some((warning) => warning.includes('superseded by'))).toBe(false);
  });

  test('GET /api/list falls back on safe pagination for bad numbers', async () => {
    const res = await request('/api/list?limit=2abc&offset=-10');
    const body = await res.json() as { results: Array<{ id: string }>; limit: number; offset: number; total: number };

    expect(res.status).toBe(200);
    expect(body.limit).toBe(10);
    expect(body.offset).toBe(0);
    expect(body.total).toBe(5);
    expect(body.results.map((item) => item.id)).toEqual(expect.arrayContaining([docId, conceptDocId]));
  });
});
