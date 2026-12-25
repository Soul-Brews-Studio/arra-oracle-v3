/** For tests of a told note's vector: the learn routes over a database of their own, with a made-up embedder and sqlite-vec. */
import '@tests/_support/own-database.ts';
import { afterAll, beforeAll, beforeEach } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIMENSIONS = 768, MODEL = 'made-up-embedder', KEY = 'made_up';
export const DATA = process.env.ORACLE_DATA_DIR!, VECTORS = join(DATA, 'vectors.db');
/** What the embedder does with the next requests. `before` runs when it was asked and has not answered yet. */
export const embedder = { given: [] as string[], down: false, before: async (): Promise<unknown> => undefined };
// The vector of a text is a count of its letters.
const server = Bun.serve({ port: 0, hostname: '127.0.0.1', idleTimeout: 60, fetch: async (req) => {
  if (embedder.down) return new Response('gone', { status: 500 });
  const { input } = await req.json() as { input: string[] };
  embedder.given.push(...input);
  await embedder.before();
  return Response.json({ embeddings: input.map((text) => Array.from({ length: DIMENSIONS }, (_, i) => 1 + [...text].filter((c) => c.charCodeAt(0) % DIMENSIONS === i).length)) });
} });

const collection = (name: string, primary: boolean, enabled: boolean) => ({
  collection: name, model: MODEL, provider: 'ollama', adapter: 'sqlite-vec', primary, enabled, embedder: { backend: 'ollama', model: MODEL, url: `http://127.0.0.1:${server.port}`, dimensions: DIMENSIONS },
});
/** vector-server.json as `PUT /api/vector/config` leaves it. `more`: a second collection beside the one that search asks. */
export const configure = ({ enabled = true, more = '' } = {}) => writeFileSync(join(DATA, 'vector-server.json'), JSON.stringify({ version: '1.0', enabled: true, host: '127.0.0.1', port: 8081,
  collections: { [KEY]: collection('made_up_notes', true, enabled), ...(more && { [more]: collection(`${more}_notes`, false, enabled) }) } }));

const NAMES = ['ORACLE_REPO_ROOT', 'ORACLE_EMBEDDER', 'OLLAMA_BASE_URL', 'ORACLE_EMBEDDING_MODEL', 'ORACLE_PRIVATE_SPACES', 'ORACLE_TENANT_TOKENS'];
const saved = Object.fromEntries(NAMES.map((name) => [name, process.env[name]]));
let handle: (request: Request) => Promise<Response>;
let factory: typeof import('@/vector/factory.ts');

export function withLearnRoutes() {
  beforeAll(async () => {
    Object.assign(process.env, { ORACLE_REPO_ROOT: DATA, ORACLE_EMBEDDER: 'ollama', OLLAMA_BASE_URL: `http://127.0.0.1:${server.port}`, ORACLE_PRIVATE_SPACES: 'cedar', ORACLE_TENANT_TOKENS: '{"cedar":"a-made-up-token"}' });
    delete process.env.ORACLE_EMBEDDING_MODEL;
    configure();
    factory = await import('@/vector/factory.ts');
    const { default: routes } = await import('@/routes/learn/routes.gen.ts');
    const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
    handle = FETCH_WRAPS['tenant-fetch']((request) => routes.handle(request)) as typeof handle;
  });
  beforeEach(() => { Object.assign(embedder, { given: [], down: false, before: async () => undefined }); });
  afterAll(async () => {
    await factory.closeCachedVectorStores();
    server.stop(true);
    for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  });
}

export async function tell(pattern: string, headers: Record<string, string> = {}) {
  const res = await handle(new Request('http://local/api/learn', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ pattern }) }));
  return { status: res.status, ...await res.json() as { id: string; embedding?: string } };
}
export const correct = async (id: string, pattern: string) => (await handle(new Request(`http://local/api/learn/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pattern }) }))).status;
export const forget = async (id: string) => (await handle(new Request(`http://local/api/learn/${encodeURIComponent(id)}`, { method: 'DELETE' }))).status;
export const store = (key?: string) => factory.ensureVectorStoreConnected(key);
/** As an index run leaves it: from here on a told note is embedded at once. */
export const startVectors = async () => { await (await store()).ensureCollection(); };
/** The notes that have a vector. */
export const stored = async (key?: string) => (await (await store(key)).getAllEmbeddings!()).ids;
/** What search by meaning has to give: the words beside the vectors. */
export const storedWords = async () => (await (await store()).query('any', 50)).documents;

/** What the next index run would do. `run`: it has been done, and its list is written. */
export async function nextRun({ run = false } = {}) {
  const { sqlite } = await import('@/db/index.ts');
  const { selectVectorRows, vectorDoc } = await import('@/scripts/index-model-rows.ts');
  const { filterVectorDocs } = await import('@/indexer/vector-doc-filter.ts');
  const { applyVectorIndexPlan, loadVectorIndexManifest, planVectorIndex, writeVectorIndexManifest } = await import('@/indexer/vector-index-manifest.ts');
  const plan = planVectorIndex(filterVectorDocs(selectVectorRows(sqlite).map(vectorDoc)).kept, loadVectorIndexManifest(sqlite, KEY), KEY);
  if (run) { await applyVectorIndexPlan(await store(), plan); writeVectorIndexManifest(sqlite, plan); }
  return { embeds: plan.changedDocs.map((doc) => doc.id), takesAway: plan.staleIds };
}
