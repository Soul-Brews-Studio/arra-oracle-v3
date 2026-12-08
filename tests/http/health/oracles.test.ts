import { afterAll, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { readOracleActivity } from '@/db/oracle-activity.ts';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';
import profileRoutes from '@/routes/profile/routes.gen.ts';
import {
  db,
  sqlite,
  learnLog,
  oracleDocuments,
  traceLog,
} from '@/db/index.ts';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const author = `oracle-audit-${stamp}`;
const session = `session-audit-${stamp}`;
const source = `learn-audit-${stamp}`;
const project = `project-audit-${stamp}`;
const docId = `doc-audit-${stamp}`;
const traceId = `trace-audit-${stamp}`;

const now = Date.now();
// The forum is a plugin (arra-forum, #3148) and owns these two tables; core's journal still creates them, so rows go in with SQL.
const threadId = Number(sqlite.prepare('INSERT INTO forum_threads (title, created_by, created_at, updated_at) VALUES (?, ?, ?, ?)').run('coverage oracle activity', 'test', now, now).lastInsertRowid);
sqlite.prepare('INSERT INTO forum_messages (thread_id, role, content, author, created_at) VALUES (?, ?, ?, ?, ?)').run(threadId, 'oracle', 'coverage message', author, now);

db.insert(traceLog).values({
  traceId,
  query: 'coverage trace',
  sessionId: session,
  createdAt: now,
  updatedAt: now,
}).run();

db.insert(learnLog).values({
  documentId: docId,
  patternPreview: 'coverage learn',
  source,
  concepts: '[]',
  createdAt: now,
  project,
}).run();

db.insert(oracleDocuments).values({
  id: docId,
  type: 'learning',
  sourceFile: `ψ/memory/learnings/${docId}.md`,
  concepts: '[]',
  createdAt: now,
  updatedAt: now,
  indexedAt: now,
  project,
}).run();

afterAll(() => {
  for (const table of ['forum_messages', 'forum_threads']) { try { sqlite.exec(`DELETE FROM ${table} WHERE ${table === 'forum_threads' ? 'id' : 'thread_id'} = ${threadId}`); } catch { /* dropped by the test below */ } }
  db.delete(traceLog).where(eq(traceLog.traceId, traceId)).run();
  db.delete(learnLog).where(eq(learnLog.documentId, docId)).run();
  db.delete(oracleDocuments).where(eq(oracleDocuments.id, docId)).run();
});

test('GET /api/oracles aggregates active identities and projects', async () => {
  const app = createHealthRoutes({
    vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: '2026-06-16T00:00:00.000Z' }),
  });
  const res = await app.handle(new Request('http://local/api/oracles?hours=1'));
  const body = await res.json() as Record<string, any>;
  const names = body.identities.map((identity: { oracle_name: string }) => identity.oracle_name);

  expect(res.status).toBe(200);
  expect(names).toContain(author);
  expect(names).toContain(session);
  expect(names).toContain(source);
  expect(body.projects.map((item: { project: string }) => item.project)).toContain(project);
  expect(body.window_hours).toBe(1);
});

test('without the forum tables the identities are the same minus the forum rows, and the call does not throw', () => {
  const forumNames = (rows: Array<{ oracle_name: string; source: string }>) => rows.filter((row) => row.source === 'forum').map((row) => row.oracle_name);
  const before = readOracleActivity(sqlite as never, undefined, 1);
  expect(forumNames(before.identities)).toContain(author);
  sqlite.exec('DROP TABLE forum_messages; DROP TABLE forum_threads;');
  const after = readOracleActivity(sqlite as never, undefined, 1);
  expect(forumNames(after.identities)).toEqual([]);
  expect(after.identities).toEqual(before.identities.filter((row) => row.source !== 'forum'));
  expect(after.projects).toEqual(before.projects);
  const scoped = readOracleActivity(sqlite as never, 'default', 1); // the tenant bind list loses the forum's `?` with the block
  expect(scoped.identities.map((row) => row.oracle_name)).toContain(session);
});

test('GET /api/oracles/thor exposes the dev-research Stormforge profile', async () => {
  const app = createHealthRoutes({
    vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: '2026-06-16T00:00:00.000Z' }),
  });
  const res = await app.handle(new Request('http://local/api/oracles/thor'));
  const body = await res.json() as Record<string, any>;
  const capabilities = body.capabilities.map((item: { id: string }) => item.id);

  expect(res.status).toBe(200);
  expect(body.id).toBe('thor-oracle');
  expect(body.name).toBe('Thor Oracle');
  expect(body.role).toBe('dev-research oracle');
  expect(body.theme).toBe('stormforge');
  expect(body.motto).toContain('ตีเหล็กจากพายุ');
  expect(capabilities).toContain('research-distillation');
  expect(capabilities).toContain('stormforge-development');
  expect(capabilities).toContain('system-thinking');
});


test('GET /api/oracles/profiles lists Thor from the registry', async () => {
  const app = profileRoutes;
  const res = await app.handle(new Request('http://local/api/oracles/profiles'));
  const body = await res.json() as Record<string, any>;

  expect(res.status).toBe(200);
  expect(body.total).toBeGreaterThanOrEqual(1);
  expect(body.profiles.map((profile: { slug: string }) => profile.slug)).toContain('thor');
  expect(body.profiles[0].defaultConcepts).toContain('thor-oracle');
});

test('GET /api/oracles/profiles/:slug reads Thor by slug or id', async () => {
  const app = profileRoutes;
  const res = await app.handle(new Request('http://local/api/oracles/profiles/thor-oracle'));
  const body = await res.json() as Record<string, any>;

  expect(res.status).toBe(200);
  expect(body.slug).toBe('thor');
  expect(body.defaultConcepts).toEqual(expect.arrayContaining(['stormforge', 'dev-research']));
});
