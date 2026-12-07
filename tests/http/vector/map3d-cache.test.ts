// GET /api/map3d sent once per build (src/server/vector-handlers/map3d.ts): same build = same bytes and ETag, 304 for
// a client that has it, gzip made once, and the build kept on disk for the next restart (src/db/map3d-disk.ts).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Elysia } from 'elysia';

const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = mkdtempSync(path.join(tmpdir(), 'map3d-cache-'));
const dbPath = path.join(root, 'oracle.db');
const tenant = `map3d-cache-${Date.now()}`;
let dbMod: typeof import('../../../src/db/index.ts');
let disk: typeof import('../../../src/db/map3d-disk.ts');
let app: Elysia;
let send: (headers?: Record<string, string>) => Promise<Response>;

beforeAll(async () => {
  process.env.ORACLE_DATA_DIR = root;
  process.env.ORACLE_DB_PATH = dbPath;
  dbMod = await import('../../../src/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(dbPath);
  disk = await import('../../../src/db/map3d-disk.ts');
  const t = await import('../../../src/middleware/tenant.ts');
  const { default: route } = await import('../../../src/routes/vector/map3d.ts');
  app = new Elysia().use(route);
  for (const id of ['c-1', 'c-2']) {
    dbMod.db.insert(dbMod.oracleDocuments).values({ id, tenantId: tenant, type: 'learning', sourceFile: `ψ/${id}.md`,
      concepts: '["cache"]', createdAt: 10, updatedAt: 10, indexedAt: 10, project: tenant }).run();
    dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `content ${id}`, 'cache');
  }
  send = (headers = {}) => t.createTenantFetch((req) => app.handle(req))(new Request('http://local/api/map3d',
    { headers: { [t.TENANT_HEADER]: tenant, ...headers } }));
});

afterAll(() => {
  dbMod.closeDb();
  if (saved.dir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dir;
  if (saved.db === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.db;
  rmSync(root, { recursive: true, force: true });
});

test('one build: same bytes and ETag each time, 304 when the client has it', async () => {
  const a = await send(), b = await send();
  const etag = a.headers.get('etag');
  expect(a.status).toBe(200);
  expect(etag).toMatch(/^"m3d-/);
  expect(a.headers.get('cache-control')).toBe('no-cache');
  expect(b.headers.get('etag')).toBe(etag);
  expect(await b.text()).toBe(await a.text());   // computed_at is the build time, not the request time
  const again = await send({ 'if-none-match': etag! });
  expect(again.status).toBe(304);
  expect(await again.text()).toBe('');
});

test('gzip is made once per build and decodes to the same JSON', async () => {
  const plain = await (await send()).text();
  const z1 = await send({ 'accept-encoding': 'gzip' }), z2 = await send({ 'accept-encoding': 'gzip' });
  expect(z1.headers.get('content-encoding')).toBe('gzip');
  const bytes = new Uint8Array(await z1.arrayBuffer());
  expect(new TextDecoder().decode(Bun.gunzipSync(bytes))).toBe(plain);
  expect(new Uint8Array(await z2.arrayBuffer())).toEqual(bytes);
  expect((JSON.parse(plain) as { documents: unknown[] }).documents).toHaveLength(2);
});

test('the build is kept on disk for the next restart', async () => {
  await send();
  const file = disk.map3dDiskPath(dbMod.sqlite.filename, tenant);
  for (let i = 0; i < 50 && !existsSync(file); i++) await Bun.sleep(20);   // written after the build, not awaited
  const kept = disk.readMap3dDisk(dbMod.sqlite.filename, tenant);
  expect(kept?.body.startsWith('{"documents":')).toBe(true);
  expect(readFileSync(file, 'utf8')).toBe(kept!.body);
  expect(disk.readMap3dDisk(dbMod.sqlite.filename, 'nobody')).toBeNull();
});
