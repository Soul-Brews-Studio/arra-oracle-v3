// The all-spaces read (#3299) tests: a temp database with notes in three spaces (the default tenant and two
// organisations), the search routes behind the real tenant-fetch layer of the middleware chain (src/middleware/chain.ts,
// which carries the X-Oracle-Tenant: * gate), and helpers to ask it.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-all-spaces-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: searchRoutes } = await import('@/routes/search/routes.gen.ts');
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');

export const TERM = 'everythingterm';
export const ORGS = ['blue-river', 'cedar'] as const;
const base = Date.UTC(2026, 11, 21);

/** One note: a document row and its FTS text. */
export function insert(id: string, tenantId: string, sourceFile: string, indexedAt: number, type = 'learning') {
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId, type, sourceFile, concepts: '[]', createdAt: indexedAt, updatedAt: indexedAt, indexedAt, createdBy: 'all-spaces-test',
  }).run();
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `${TERM} note ${id}`, '');
}

for (const id of ORGS) {
  dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', base, base);
}
// 7 notes here, 5 in blue-river, 3 in cedar; interleaved in time, some at the very same moment, and one path
// (ψ/inbox/focus.md) held by all three spaces: it is three notes, not one.
for (let i = 0; i < 7; i++) insert(`self-${i}`, 'default', `ψ/memory/self-${i}.md`, base + i * 3);
for (let i = 0; i < 5; i++) insert(`blue-${i}`, 'blue-river', `ψ/memory/blue-${i}.md`, base + i * 3 + 1);
for (let i = 0; i < 3; i++) insert(`cedar-${i}`, 'cedar', `ψ/memory/cedar-${i}.md`, base + i * 3);
insert('self-focus', 'default', 'ψ/inbox/focus.md', base + 100);
insert('blue-focus', 'blue-river', 'ψ/inbox/focus.md', base + 100);
insert('cedar-focus', 'cedar', 'ψ/inbox/focus.md', base + 100);
export const COUNTS: Record<string, number> = { default: 8, 'blue-river': 6, cedar: 4 };

const handler = FETCH_WRAPS['tenant-fetch']((request) => searchRoutes.handle(request));

export async function ask(route: string, headers: Record<string, string> = {}, method = 'GET') {
  const res = await handler(new Request(`http://local${route}`, { method, headers, ...(method === 'POST' ? { body: '{}' } : {}) }));
  return { status: res.status, body: await res.json() as any };
}

export const EVERYTHING = { 'X-Oracle-Tenant': '*' };
