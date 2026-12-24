/**
 * Search by meaning, without being asked for it: an embedder that runs on THIS machine is found by itself, written into the arra's own
 * vector-server.json, and each note gets its vector in the same run that read it. Without one the search goes by words, and that is said.
 */
import { isLoopbackBase } from '@/arra/loopback-base.ts';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { writeVectorIndexManifest } from '@/indexer/vector-index-manifest.ts';
import { loadVectorConfig, writeVectorConfig, type VectorServerConfig } from '@/vector/config.ts';
import { ensureVectorStoreConnected, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { detectEmbeddingProviders } from '@/vector/provider-detection.ts';
import { quietly } from './app.ts';

/**
 * Ollama, and the Neural Engine app that speaks as Ollama does. A machine elsewhere is never asked: the notes stay here. ARRA_EMBEDDERS names other places on this machine,
 * with commas between them, or `none`.
 */
function places(): string[] {
  const named = process.env.ARRA_EMBEDDERS?.trim();
  if (named === 'none') return [];
  const all = named ? named.split(',') : [process.env.OLLAMA_HOST, process.env.OLLAMA_BASE_URL, 'http://127.0.0.1:11434', 'http://127.0.0.1:11445'];
  return [...new Set(all.map((place) => place?.trim()).filter((place): place is string => !!place)
    .map((place) => (/^https?:/.test(place) ? place : `http://${place}`)))].filter(isLoopbackBase);
}
/** Models that know Thai and English, best first. */
const MODELS = [/^embeddinggemma/, /^bge-m3/, /^qwen3-embedding/, /^snowflake-arctic-embed2/];

export interface Embedder { url: string; model: string }
export async function findEmbedder(): Promise<Embedder | null> {
  const asked = await Promise.all(places().map(async (url) => ({ url, models: (await detectEmbeddingProviders({ env: {}, ollamaUrl: url, timeoutMs: 400 })).providers[0]!.models })));
  for (const wanted of MODELS) for (const { url, models } of asked) { const model = models.find((name) => wanted.test(name)); if (model) return { url, model }; }
  return null;
}

const keyOf = (config: VectorServerConfig | null) => (config?.enabled ? Object.entries(config.collections).find(([, one]) => one.primary)?.[0] : undefined);
export const modelInUse = (): string | undefined => { const config = loadVectorConfig(), key = keyOf(config); return key ? config!.collections[key]!.model : undefined; };

/** Writes down the embedder that was found, once. A choice somebody made stays. */
export async function setUpMeaning(): Promise<string | undefined> {
  const now = modelInUse();
  if (now) return now;
  const found = await findEmbedder();
  if (!found) return undefined;
  const key = found.model.replace(/[^a-z0-9]+/gi, '-'), embedder = { backend: 'ollama' as const, model: found.model, url: found.url };
  writeVectorConfig({ version: '1.0', enabled: true, host: '127.0.0.1', port: 8081, collections: { [key]: { collection: `oracle_knowledge_${key.replaceAll('-', '_')}`, model: found.model, provider: 'ollama', adapter: 'lancedb', primary: true, embedder } } } as VectorServerConfig);
  return found.model;
}

/** A vector holds the text of its note and is found by itself: it goes when the row goes, with its line in the index run's list, so a note that comes back gets one again. */
export async function dropVectors(ids: string[]): Promise<void> {
  const modelKey = keyOf(loadVectorConfig());
  if (!ids.length || !modelKey) return;
  await quietly(async () => {
    const store = await ensureVectorStoreConnected(primaryModelKey(getEmbeddingModels()));
    for (let i = 0; i < ids.length; i += 500) {
      const staleIds = ids.slice(i, i + 500);
      await store.deleteDocuments?.(staleIds);
      writeVectorIndexManifest(sqlite, { modelKey, docs: [], changedDocs: [], staleIds, entries: [], skipped: 0, total: 0 });
    }
  });
}

/** The vectors of the notes that have none yet, or an old one. In a process of its own: a long run can be stopped, and goes on where it was. */
export async function writeVectors(show: (line: string) => void = () => {}): Promise<{ written: number; failed: boolean }> {
  const key = keyOf(loadVectorConfig());
  if (!key) return { written: 0, failed: false };
  const run = Bun.spawn([process.execPath, `${import.meta.dir}/../scripts/index-model.ts`, key], { env: { ...process.env, ORACLE_DATA_DIR, ORACLE_REPO_ROOT: REPO_ROOT }, stdout: 'pipe', stderr: 'ignore' });
  let text = '';
  for await (const part of run.stdout.pipeThrough(new TextDecoderStream())) { text += part; const step = /Embedded (\d+)\/(\d+)/g; for (const [, done, all] of part.matchAll(step)) if (Number(all) > 200) show(`${done} of ${all} notes understood`); }
  const failed = (await run.exited) !== 0;
  return { written: Number(/"embedded": (\d+)/.exec(text)?.[1] ?? 0), failed };
}
