import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-phase1-entity-eval-'));
const stamp = `${Date.now()}${Math.random().toString(16).slice(2)}`;
const tenantA = `phase1-a-${stamp}`;
const tenantB = `phase1-b-${stamp}`;
const savedEnv = {
  data: process.env.ORACLE_DATA_DIR,
  db: process.env.ORACLE_DB_PATH,
};

type Db = typeof import('@/db/index.ts');
type SearchBody = { results: Array<Record<string, any>> };
// /api/ask is the arra-ask plugin now (#3136); its evidence step stays here as host.documents.retrieve (src/search/ask-evidence.ts).
type AskBody = { citations: Array<{ id: string }>; sources: Array<{ entityMatches?: string[] }> };
type CaseKey = 'exact' | 'alias' | 'bigram' | 'tenant' | 'stale' | 'entityOnly';

let db: Db;
let searchRoutes: { handle: (request: Request) => Response | Promise<Response> };
let retrieveAskEvidence: typeof import('@/search/ask-evidence.ts').retrieveAskEvidence;
let runWithTenant: typeof import('@/middleware/tenant.ts').runWithTenant;
let tenantHeader: string;
let createTenantFetch: typeof import('@/middleware/tenant.ts').createTenantFetch;
let entityKey: (value: string) => string;

const cases = {
  exact: pair('exact', 'Valkyrie Project'),
  alias: pair('alias', 'Application Programming Interface', 'API'),
  bigram: pair('bigram', 'Redwood Bridge'),
  tenant: { anchor: `p1tenant${stamp}`, entity: 'Tenant Ghost', plain: `tenant-a-${stamp}`, linked: `tenant-b-${stamp}` },
  stale: { anchor: `p1stale${stamp}`, entity: 'Atlas Runbook', old: `stale-old-${stamp}`, current: `stale-current-${stamp}` },
  entityOnly: { anchor: `p1only${stamp}`, entity: 'Nebula Vault', candidate: `only-candidate-${stamp}`, hidden: `only-hidden-${stamp}` },
};

function pair(key: string, entity: string, queryEntity = entity) {
  return { anchor: `p1${key}${stamp}`, entity, queryEntity, plain: `${key}-plain-${stamp}`, linked: `${key}-linked-${stamp}` };
}

beforeAll(async () => {
  await import('@/config.ts');
  process.env.ORACLE_DATA_DIR = root;
  process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
  db = await import('@/db/index.ts');
  db.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  const tenant = await import('@/middleware/tenant.ts');
  createTenantFetch = tenant.createTenantFetch;
  tenantHeader = tenant.TENANT_HEADER;
  ({ default: searchRoutes } = await import('@/routes/search/routes.gen.ts'));
  ({ retrieveAskEvidence } = await import('@/search/ask-evidence.ts'));
  runWithTenant = tenant.runWithTenant;
  ({ entityKey } = await import('@/search/entity-ranking.ts'));
  seed();
});

afterAll(() => {
  db?.closeDb();
  restore('ORACLE_DATA_DIR', savedEnv.data);
  restore('ORACLE_DB_PATH', savedEnv.db);
  if (fs.existsSync(root)) fs.rmSync(root, { recursive: true, force: true });
});

// The memory fanout leg of this baseline left with the memory cluster (#3149): the arra-memory-tiers plugin's tests/parity-search.test.ts
// and tests/loader-contract.test.ts hold fanout's entity signal, tenant filter and asOf filter.
describe('Phase 1 entity golden eval baseline', () => {
  test('current /api/search, the ask evidence capture exact and bigram entity boosts', async () => {
    for (const key of ['exact', 'bigram'] as CaseKey[]) {
      const item = cases[key] as ReturnType<typeof pair>;
      const q = `${item.queryEntity} ${item.anchor}`;
      expect(ids(await search(q))).toEqual([item.linked, item.plain]);
      const ask = await askJson(q);
      expect(ask.citations[0]).toMatchObject({ id: item.linked });
      expect(ask.sources[0].entityMatches).toContain(item.entity);
    }
  });

  test('acronym alias is boosted in /api/search and the ask evidence', async () => {
    const item = cases.alias;
    const q = `${item.queryEntity} ${item.anchor}`;
    expect(ids(await search(q))).toEqual([item.linked, item.plain]);
    expect((await askJson(q)).citations.map((hit) => hit.id)).toEqual([item.linked, item.plain]);
  });

  test('tenant isolation blocks cross-tenant entity matches in search and ask', async () => {
    const q = `${cases.tenant.entity} ${cases.tenant.anchor}`;
    expect(ids(await search(q))).toEqual([cases.tenant.plain]);
    expect((await askJson(q)).citations.map((item) => item.id)).toEqual([cases.tenant.plain]);
  });

  test('asOf filters stale entity matches in search and ask', async () => {
    const q = `${cases.stale.entity} ${cases.stale.anchor}`;
    const asOf = '2026-01-01T00:00:00.000Z';
    expect(ids(await search(q, `&asOf=${encodeURIComponent(asOf)}`))).toEqual([cases.stale.current]);
    expect((await askJson(q, { asOf })).citations.map((item) => item.id)).toEqual([cases.stale.current]);
  });

  test('entity-only sidecar hits do not appear unless the document is already a retrieval candidate', async () => {
    const q = `${cases.entityOnly.entity} ${cases.entityOnly.anchor}`;
    expect(ids(await search(q))).toEqual([cases.entityOnly.candidate]);
    expect((await askJson(q)).citations.map((item) => item.id)).toEqual([cases.entityOnly.candidate]);
  });
});

function seed() {
  for (const key of ['exact', 'alias', 'bigram'] as const) {
    const item = cases[key];
    doc(item.plain, tenantA, item.anchor);
    doc(item.linked, tenantA, item.anchor, item.entity);
  }
  doc(cases.tenant.plain, tenantA, cases.tenant.anchor);
  doc(cases.tenant.linked, tenantB, cases.tenant.anchor, cases.tenant.entity);
  doc(cases.stale.old, tenantA, cases.stale.anchor, cases.stale.entity, {
    validTime: Date.parse('2024-01-01T00:00:00.000Z'),
    supersededBy: cases.stale.current,
    supersededAt: Date.parse('2025-01-01T00:00:00.000Z'),
  });
  doc(cases.stale.current, tenantA, cases.stale.anchor, undefined, {
    validTime: Date.parse('2025-01-01T00:00:00.000Z'),
  });
  doc(cases.entityOnly.candidate, tenantA, cases.entityOnly.anchor);
  doc(cases.entityOnly.hidden, tenantA, 'not a candidate', cases.entityOnly.entity);
}

function doc(id: string, tenantId: string, content: string, entity?: string, extra: Record<string, unknown> = {}) {
  const now = Date.parse('2026-07-05T00:00:00.000Z');
  db.db.insert(db.oracleDocuments).values({
    id, tenantId, type: 'learning', sourceFile: `eval/${id}.md`,
    concepts: JSON.stringify(['phase1', 'entity']), createdAt: now, updatedAt: now, indexedAt: now,
    project: 'phase1-entity-eval', createdBy: 'phase1-eval', ...extra,
  }).run();
  db.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, content, 'phase1 entity');
  if (entity) db.db.insert(db.oracleEntityLinks).values({
    id: `${tenantId}:${id}:${entityKey(entity)}`, tenantId, documentId: id, entity,
    entityKey: entityKey(entity), weight: 1, createdAt: now, updatedAt: now,
  }).run();
}

async function search(q: string, suffix = ''): Promise<SearchBody> {
  const res = await createTenantFetch((req) => searchRoutes.handle(req))(new Request(
    `http://local/api/search?q=${encodeURIComponent(q)}&mode=fts&limit=5${suffix}`,
    { headers: { [tenantHeader]: tenantA } },
  ));
  expect(res.status).toBe(200);
  return res.json();
}

/** What the ask plugin's answer is built from: the retrieval step, run in tenant A, shaped like the answer's citations and sources. */
async function askJson(q: string, extra: Record<string, unknown> = {}): Promise<AskBody> {
  const evidence = await runWithTenant(tenantA, () => retrieveAskEvidence({ q, limit: 5, ...extra }));
  expect(evidence.ok).toBe(true);
  if (!evidence.ok) throw new Error(evidence.error);
  const results = evidence.results as unknown as Array<Record<string, any>>;
  return {
    citations: results.map((hit) => ({ id: hit.id })),
    sources: results.map((hit) => ({ entityMatches: hit.entity_matches ?? hit.entityLinkMatches })),
  };
}


function ids(body: { results: Array<{ id: string }> }) {
  return body.results.map((item) => item.id);
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
