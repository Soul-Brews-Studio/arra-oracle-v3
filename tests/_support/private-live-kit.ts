// Three private spaces behind the real tenant-fetch layer (#3436): relic and cedar are switched on for their own vectors, birch
// is private but not switched on. A temp database, a temp repo root and a fake embedder on a loopback port. Made-up data only.
import fs from 'node:fs';
import path from 'node:path';
import { Elysia } from 'elysia';
import * as lancedb from '@lancedb/lancedb';
import { embedAnswer as byLastWord, fakeEmbedder, privateEnv } from '@tests/_support/private-store-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const root = tempDir('private-live-');
/** A learned note ends in a footer line; its last own word is what counts here. */
export const embedAnswer: typeof byLastWord = (input, request) => byLastWord(input.map((text) => text.replace(/\s+---\s+\*Added via[\s\S]*$/, '')), request);
export const local = fakeEmbedder(embedAnswer);
export const KEYS: Record<string, string> = { relic: 'relic-made-up-token', cedar: 'cedar-made-up-token', birch: 'birch-made-up-token' };
export const ENV: Record<string, string | undefined> = {
  ...privateEnv(local.url, root), ORACLE_DB_PATH: path.join(root, 'oracle.db'), ORACLE_REPO_ROOT: path.join(root, 'repo'),
  ORACLE_PRIVATE_SPACES: 'relic,cedar,birch', ORACLE_TENANT_TOKENS: Object.entries(KEYS).map(([id, key]) => `${id}=${key}`).join(','),
  ORACLE_PRIVATE_VECTOR_SPACES: 'relic,cedar', ORACLE_VECTOR_ENABLED: undefined, BUN_CONFIG_VERBOSE_FETCH: undefined, ORACLE_INDEXER_ENQUEUE: undefined, ORACLE_TENANT_ID: undefined, ORACLE_TENANT_TOKEN: undefined,
};
fs.mkdirSync(ENV.ORACLE_REPO_ROOT!, { recursive: true });
for (const [key, value] of Object.entries(ENV)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(ENV.ORACLE_DB_PATH!);
export const { sqlite } = dbMod;
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
const { catchUpIdle } = await import('@/vector/private-catch-up.ts');
const routes = await Promise.all(['search', 'learn', 'files', 'tiers'].map((name) => import(`@/routes/${name}/routes.gen.ts`)));
const app = routes.reduce((all, { default: part }) => all.use(part), new Elysia());
const handler = FETCH_WRAPS['tenant-fetch']((request) => app.handle(request));
export { catchUpIdle };

/** A request in `space` with its token (or `key`). */
export async function send(space: string, method: string, route: string, body?: unknown, key = KEYS[space]) {
  const res = await handler(new Request(`http://local${route}`, {
    method, headers: { 'content-type': 'application/json', 'x-oracle-tenant': space, ...(key ? { 'x-oracle-tenant-token': key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
  }));
  return { status: res.status, body: await res.json() as any };
}
/** The same, and the job it starts awaited. */
export async function ask(...request: Parameters<typeof send>) {
  const answer = await send(...request);
  await catchUpIdle();
  return answer;
}
export const learn = async (space: string, pattern: string): Promise<string> => (await ask(space, 'POST', '/api/learn', { pattern })).body.id;
/** The ids meaning search finds: the fake embedder puts texts with the same last word together. */
export const meaning = async (space: string, q: string): Promise<string[]> => (await ask(space, 'GET', `/api/search?mode=vector&limit=5&q=${encodeURIComponent(q)}`)).body.results
  .filter((hit: { source: string; distance: number }) => hit.source === 'vector' && hit.distance < 0.1).map((hit: { id: string }) => hit.id);

export const todo = () => sqlite.query('SELECT tenant_id AS space, doc_id AS id, tries FROM private_vector_todo ORDER BY doc_id').all() as Array<{ space: string; id: string; tries: number }>;
export const folderOf = (space: string) => path.join(root, 'private-vectors', space);
/** What really is in a space's table: id and stamp. */
export async function stored(space: string): Promise<Array<{ id: string; stamp: string }>> {
  if (!fs.existsSync(folderOf(space))) return [];
  const db = await lancedb.connect(folderOf(space)), table = await db.openTable('private_docs');
  const rows = (await table.query().select(['id', 'metadata']).toArray()).map((row) => ({ id: String(row.id), stamp: JSON.parse(row.metadata).tenant_id as string }));
  db.close();
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}
/** How many files of the space's folder hold these bytes. */
export const filesWith = (space: string, bytes: string) => fs.readdirSync(folderOf(space), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && fs.readFileSync(path.join(entry.parentPath, entry.name)).includes(bytes)).length;
