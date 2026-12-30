// GET /api/list?space=hub:<name> pages through the whole space, even when its notes sit far below the newest ones.
// The route used to cut each page from a window of the whole list (limit * 4 + offset rows from offset 0), so the
// Feed's "Load more" stopped after the first window and `total` was the count inside that window.
import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Elysia } from 'elysia';

const saved = { dataDir: process.env.ORACLE_DATA_DIR, dbPath: process.env.ORACLE_DB_PATH };
const root = mkdtempSync(path.join(tmpdir(), 'arra-list-space-'));
const dbPath = path.join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const { default: listRoute } = await import('@/routes/search/list.ts');
const app = new Elysia().use(listRoute);

afterAll(() => {
  dbMod.closeDb();
  if (saved.dataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dataDir;
  if (saved.dbPath === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.dbPath;
  rmSync(root, { recursive: true, force: true });
});

function insert(id: string, origin: string | null, indexedAt: number) {
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, type: 'learning', sourceFile: `ψ/memory/${id}.md`, concepts: '[]', createdAt: indexedAt, updatedAt: indexedAt,
    indexedAt, origin, createdBy: 'space-list-test',
  }).run();
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `note ${id}`, '');
}

// 150 newer notes of this machine, then 30 older notes of one hub: the hub's notes are all past the old window.
const base = Date.UTC(2026, 11, 21);
for (let i = 0; i < 150; i++) insert(`self-${i}`, null, base + 1_000 + i);
for (let i = 0; i < 30; i++) insert(`team-${i}`, 'hub:team', base + i);

test('a hub space pages past the first window: every note once, and the total is the whole space', async () => {
  const seen: string[] = [];
  let total = -1;
  for (let offset = 0; offset < 60; offset += 10) {
    const res = await app.handle(new Request(`http://local/api/list?space=hub:team&limit=10&offset=${offset}`));
    expect(res.status).toBe(200);
    const body = await res.json() as { results: Array<{ id: string }>; total: number };
    total = body.total;
    if (body.results.length === 0) break;
    seen.push(...body.results.map((r) => r.id));
  }
  expect(total).toBe(30);
  expect(seen).toHaveLength(30);
  expect(new Set(seen).size).toBe(30);
  expect(seen.every((id) => id.startsWith('team-'))).toBe(true);
});
