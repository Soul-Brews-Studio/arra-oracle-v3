/**
 * Search by meaning, without being asked for it: an embedder that runs on THIS machine is found by itself and written into the arra's own
 * vector-server.json. A note without a vector is owed one, and gets it at the next look (vectors.ts). Without an embedder the search goes by words, and
 * that is said.
 */
import { isLoopbackBase } from '@/arra/loopback-base.ts';
import { getSetting, setSetting, sqlite } from '@/db/index.ts';
import { writeVectorIndexManifest } from '@/indexer/vector-index-manifest.ts';
import { loadVectorConfig, writeVectorConfig, type VectorServerConfig } from '@/vector/config.ts';
import { ensureVectorStoreConnected, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { detectEmbeddingProviders } from '@/vector/provider-detection.ts';
import { quietly } from './app.ts';

export { writeKept, writeVectors, type Written } from './vectors.ts';

/**
 * Ollama, and the Neural Engine app that speaks as Ollama does. A machine elsewhere is never asked: the notes stay here. ARRA_EMBEDDERS names other
 * places on this machine, with commas between them, or `none`.
 */
function places(): string[] {
  const named = process.env.ARRA_EMBEDDERS?.trim();
  if (named === 'none') return [];
  const all = named ? named.split(',') : [process.env.OLLAMA_HOST, process.env.OLLAMA_BASE_URL, 'http://127.0.0.1:11434', 'http://127.0.0.1:11445'];
  const given = all.map((place) => place?.trim()).filter((place): place is string => !!place);
  return [...new Set(given.map((place) => (/^https?:/.test(place) ? place : `http://${place}`)))].filter(isLoopbackBase);
}
/** Models that know Thai and English, best first. */
const MODELS = [/^embeddinggemma/, /^bge-m3/, /^qwen3-embedding/, /^snowflake-arctic-embed2/];

export interface Embedder { url: string; model: string }
/** The models at a place, or null when nobody answers there. */
async function modelsAt(url: string): Promise<string[] | null> {
  const [said] = (await detectEmbeddingProviders({ env: {}, ollamaUrl: url, timeoutMs: 400 })).providers;
  return said?.available ? said.models : null;
}
export async function findEmbedder(): Promise<Embedder | null> {
  const asked = await Promise.all(places().map(async (url) => ({ url, models: await modelsAt(url) ?? [] })));
  for (const wanted of MODELS) for (const { url, models } of asked) {
    const model = models.find((name) => wanted.test(name));
    if (model) return { url, model };
  }
  return null;
}

/** The name of a model's collection in vector-server.json. */
const keyFor = (model: string) => model.replace(/[^a-z0-9]+/gi, '-');
export const keyOf = (config: VectorServerConfig | null) =>
  (config?.enabled ? Object.entries(config.collections).find(([, one]) => one.primary)?.[0] : undefined);
const inUse = () => { const config = loadVectorConfig(), key = keyOf(config); return key ? { key, ...config!.collections[key]! } : undefined; };
export const modelInUse = (): string | undefined => inUse()?.model;
/** Does the embedder in use answer at this moment? */
export const embedderAnswers = async (): Promise<boolean> => { const url = inUse()?.embedder?.url; return !url || await modelsAt(url) !== null; };

/**
 * Writes down the embedder that was found. It stays, also while it does not answer and when another one comes. Only one that was found by itself, and
 * whose model was taken away while its place still answers, makes room for another: then every note is owed a new vector, and the old ones go.
 */
export async function setUpMeaning(): Promise<string | undefined> {
  const now = inUse(), left = now?.embedder?.url && now.key === keyFor(now.model) ? await modelsAt(now.embedder.url) : null;
  if (now && (!left || left.includes(now.model))) return now.model;
  const found = await findEmbedder();
  if (!found) return now?.model;
  if (now) {
    await quietly(async () => (await ensureVectorStoreConnected(primaryModelKey(getEmbeddingModels()))).deleteCollection());
    sqlite.query('DELETE FROM vector_index_manifest WHERE model_key = ?').run(now.key);
  }
  const { model, url } = found, key = keyFor(model), collection = `oracle_knowledge_${key.replaceAll('-', '_')}`;
  const collections = { [key]: { collection, model, provider: 'ollama', adapter: 'lancedb', primary: true, embedder: { backend: 'ollama', model, url } } };
  writeVectorConfig({ version: '1.0', enabled: true, host: '127.0.0.1', port: 8081, collections } as VectorServerConfig);
  oweVectors();
  return model;
}

const OWED = 'own_vectors_owed';
/** Are there notes without a vector? `next`: the next look gives them one. `slow`: the embedder took too long for somebody who waited (vectors.ts). */
export type Owed = '' | 'next' | 'slow';
export const vectorsOwed = (): Owed => (getSetting(OWED) ?? '') as Owed;
export const oweVectors = (when: Owed = 'next'): void => setSetting(OWED, when);

/**
 * A vector holds the text of its note and is found by itself: it goes when the row goes, with its line in the list, so a note that comes back gets one
 * again.
 */
export async function dropVectors(ids: string[]): Promise<void> {
  const modelKey = keyOf(loadVectorConfig());
  if (!ids.length || !modelKey) return;
  const listed = 'SELECT chunk_id AS id FROM vector_index_manifest WHERE id IN (SELECT ?1 || \':\' || value FROM json_each(?2))';
  const have = (sqlite.query(listed).all(modelKey, JSON.stringify(ids)) as Array<{ id: string }>).map((row) => row.id);
  if (have.length) await quietly(async () => {
    const store = await ensureVectorStoreConnected(primaryModelKey(getEmbeddingModels()));
    for (let i = 0; i < have.length; i += 500) {
      const staleIds = have.slice(i, i + 500);
      await store.deleteDocuments?.(staleIds);
      writeVectorIndexManifest(sqlite, { modelKey, docs: [], changedDocs: [], staleIds, entries: [], skipped: 0, total: 0 });
    }
  });
}

/** ms. So long a question waits for the embedder; then it goes by words, and that is said. */
export const PATIENCE = 1000;
/**
 * Asked once, and not for longer than this. To be said before anything of a process touches the search: whoever asks the embedder reads it when it is
 * made.
 */
export function notLongerThan(ms = PATIENCE): void {
  process.env.ORACLE_EMBED_TIMEOUT_MS ??= String(ms);
  process.env.ORACLE_EMBED_ATTEMPTS ??= '1';
}
