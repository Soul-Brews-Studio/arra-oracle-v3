// Every writer of notes on one temp box: a temp HOME, a temp data dir, a temp database and a temp repo root with a
// ψ/memory in it. Import it first: the paths are set before any `@/` module reads them. Nothing here is the real box.
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const root = tempDir('arra-note-writers-');
export const repoRoot = path.join(root, 'repo');
for (const dir of [path.join(repoRoot, 'ψ/memory/learnings'), path.join(root, 'home'), path.join(root, 'data')]) fs.mkdirSync(dir, { recursive: true });
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.ORACLE_REPO_ROOT = repoRoot;
process.env.ORACLE_INDEXER_ENQUEUE = '1'; // no embedder in a test

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { createTenantFetch } = await import('@/middleware/tenant.ts');

export type Row = { id: string; type: string; source_file: string; project: string | null; concepts: string; created_by: string | null; tier: string | null; superseded_by: string | null; tenant_id: string };
export const row = (id: string) => dbMod.sqlite.prepare('SELECT * FROM oracle_documents WHERE id = ?').get(id) as Row | null;
export const rowsOf = (sourceFile: string) => dbMod.sqlite.prepare('SELECT * FROM oracle_documents WHERE source_file = ? ORDER BY id').all(sourceFile) as Row[];
export const rowCount = () => (dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM oracle_documents').get() as { n: number }).n;
export const textOf = (id: string) => (dbMod.sqlite.prepare('SELECT content FROM oracle_fts WHERE id = ?').get(id) as { content: string } | null)?.content ?? null;

/** Write a file under the temp repo root; returns its absolute path. */
export function write(rel: string, text: string): string {
  const file = path.join(repoRoot, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}
export const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf-8');
export const exists = (rel: string) => fs.existsSync(path.join(repoRoot, rel));

/** A stored note as a writer left it: the row and its full-text row. `file: true` also writes the file. */
export function seed(doc: { id: string; sourceFile: string; createdBy: string; content?: string; project?: string | null; file?: boolean }): void {
  const content = doc.content ?? `# Note ${doc.id}\n\nThe body of ${doc.id}.\n`;
  dbMod.sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, project, created_by, tier)
    VALUES (?, 'default', 'learning', ?, '["seeded"]', 1000, 1000, 1000, ?, ?, 'learning')`).run(doc.id, doc.sourceFile, doc.project ?? null, doc.createdBy);
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(doc.id, content, 'seeded');
  if (doc.file) write(doc.sourceFile, content);
}

/** The three path shapes a stored note has when its file is not under the root's own ψ/memory, each by its own writer. */
export const OUTSIDE = [
  { id: 'learning_outbox_report', sourceFile: 'ψ/outbox/2026-12-01_report.md', createdBy: 'indexer' },
  { id: 'learning_vault_note', sourceFile: 'github.com/acme/widgets/ψ/memory/learnings/x.md', createdBy: 'indexer', project: 'github.com/acme/widgets' },
  { id: 'plugin_library_tide-1', sourceFile: 'plugin/library/tide-1', createdBy: 'plugin:library' },
] as const;

/**
 * A project-memory note as the indexer stores it: the id is `learning_` plus the note's whole path, slashes included
 * (tests/unit/indexer/project-memory-note-second-run-same-row.test.ts runs the indexer and finds this id).
 */
export const SLASHED = { id: 'learning_github.com/acme/widgets/ψ/memory/learnings/2026-12-01_gear-train', sourceFile: 'github.com/acme/widgets/ψ/memory/learnings/2026-12-01_gear-train.md', createdBy: 'indexer', project: 'github.com/acme/widgets' } as const;

type Routes = { handle(request: Request): Response | Promise<Response> };
/** A route folder behind the tenant fetch layer: `call('PUT', '/api/learn/x', body)` answers `{ status, body }`. An id with a `/` in it goes through encodeURIComponent; such a route is sent as it is. */
export function routesOf(routes: Routes) {
  const handler = createTenantFetch((request) => routes.handle(request));
  return async (method: string, route: string, body?: unknown, headers: Record<string, string> = {}) => {
    const init: RequestInit = body === undefined ? { method, headers } : { method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) };
    const res = await handler(new Request(`http://local${/%[0-9A-F]{2}/.test(route) ? route : encodeURI(route)}`, init));
    const text = await res.text();
    try { return { status: res.status, body: JSON.parse(text) as any }; } catch { return { status: res.status, body: text as any }; } // a path no route has answers plain text
  };
}

/** The context an MCP tool handler gets, on this box. */
export const toolContext = () => ({ db: dbMod.db, sqlite: dbMod.sqlite, repoRoot, vectorStatus: 'unknown', version: 'test' }) as unknown as import('@/tools/types.ts').ToolContext;
/** The JSON an MCP tool answered. */
export const toolJson = (res: { content: { text?: string }[]; isError?: boolean }) => ({ isError: res.isError === true, out: JSON.parse(res.content[0].text ?? '{}') as Record<string, any> });
