/**
 * Registry of embedding services (#3123): the `embedders` block of vector-server.json, read and written the way
 * service-registry.ts does the vector stores (ORACLE_DATA_DIR, the same file). A service is any server that speaks
 * the embedder contract (docs/design/embedder-contract.md). Core keeps the endpoint, never a key.
 */
import fs from 'node:fs';
import path from 'node:path';
import { configPath, generateDefaultConfig, loadVectorConfig, writeVectorConfig, type EmbedderServiceConfig } from './config.ts';
import { RemoteHttpEmbeddings } from './embedding-backends.ts';

export interface RegisteredEmbedder extends EmbedderServiceConfig { name: string }
export type EmbedderInput = { name: string; endpoint: string; model?: string; plugin?: string; enabled?: boolean };

export interface EmbedderTestResult {
  name: string;
  /** The service answered something: /health was 2xx or the probe embed worked. */
  reachable: boolean;
  /** GET /health was 2xx. */
  health: boolean;
  /** GET /info answered with a usable model list. */
  infoAvailable: boolean;
  /** The probe embed returned a vector. */
  embedOk: boolean;
  /** Vector length: from the probe embed, else from /info for the registered model. */
  dimension?: number;
  /** Round trip of the probe embed in ms. */
  latencyMs?: number;
  models: string[];
  contract?: number;
  error?: string;
  checkedAt: string;
}

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const PROBE_TEXT = 'oracle embedder probe';
const TEST_TIMEOUT_MS = 5_000;

/** The URL a service is posted to: its endpoint, with `/embed` appended unless it already ends with it. */
export function embedUrl(endpoint: string): string {
  const base = endpoint.replace(/\/+$/, '');
  return base.endsWith('/embed') ? base : `${base}/embed`;
}

/** Trim and check an endpoint: http(s) only, no credentials and no query (the service owns its keys). */
export function validateEndpoint(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
  if (!value) throw new Error('endpoint is required');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(`endpoint must be an http(s) URL, got: ${value}`); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`endpoint must be an http(s) URL, got: ${value}`);
  if (url.username || url.password) throw new Error('endpoint must not carry credentials: the service owns its API key');
  if (url.search || url.hash) throw new Error('endpoint must not carry a query string or fragment');
  return value;
}

function validate(input: EmbedderInput): RegisteredEmbedder {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new Error('embedder name is required');
  if (!NAME_RE.test(name)) throw new Error(`invalid embedder name: ${name} (letters, digits, . _ : -; at most 64)`);
  const model = typeof input.model === 'string' ? input.model.trim() : '';
  const plugin = typeof input.plugin === 'string' ? input.plugin.trim() : '';
  return { name, endpoint: validateEndpoint(input.endpoint), ...(model && { model }), ...(plugin && { plugin }), enabled: input.enabled !== false };
}

function readAll(): Record<string, EmbedderServiceConfig> {
  const raw = loadVectorConfig(configPath())?.embedders;
  const out: Record<string, EmbedderServiceConfig> = {};
  for (const [name, item] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    if (!item || typeof item.endpoint !== 'string' || !item.endpoint) continue;
    out[name] = { endpoint: item.endpoint, ...(item.model && { model: item.model }), ...(item.plugin && { plugin: item.plugin }), enabled: item.enabled !== false };
  }
  return out;
}

/** Load the file, let `change` edit the embedders block, write it back. No `embedders` key is written when none is left. */
function mutate(change: (embedders: Record<string, EmbedderServiceConfig>) => boolean): boolean {
  const fp = configPath();
  const loaded = loadVectorConfig(fp);
  if (!loaded && fs.existsSync(fp)) throw new Error(`${fp} exists but cannot be parsed: refusing to overwrite it`);
  const config = loaded ?? generateDefaultConfig();
  const embedders = { ...(config.embedders ?? {}) };
  if (!change(embedders)) return false;
  const next = { ...config };
  if (Object.keys(embedders).length) next.embedders = embedders; else delete next.embedders;
  const tmp = path.join(path.dirname(fp), `.${path.basename(fp)}.${process.pid}.${Date.now()}.tmp`);
  writeVectorConfig(next, tmp);
  fs.renameSync(tmp, fp);
  return true;
}

export function listEmbedders(): RegisteredEmbedder[] {
  return Object.entries(readAll()).map(([name, item]) => ({ name, ...item })).sort((a, b) => a.name.localeCompare(b.name));
}

export function getEmbedder(name: string): RegisteredEmbedder | undefined {
  const item = readAll()[name];
  return item ? { name, ...item } : undefined;
}

/** Add or replace one service. Throws on a bad name or endpoint; nothing is written then. */
export function registerEmbedder(input: EmbedderInput): RegisteredEmbedder {
  const { name, ...entry } = validate(input);
  mutate((embedders) => { embedders[name] = entry; return true; });
  return { name, ...entry };
}

export function unregisterEmbedder(name: string): boolean {
  return mutate((embedders) => name in embedders && delete embedders[name]);
}

/** /health, /info and one probe embed. Never throws: a failure is the `error` field. */
export async function testEmbedder(name: string): Promise<EmbedderTestResult> {
  const result: EmbedderTestResult = { name, reachable: false, health: false, infoAvailable: false, embedOk: false, models: [], checkedAt: new Date().toISOString() };
  const entry = getEmbedder(name);
  if (!entry) return { ...result, error: `embedder service "${name}" is not registered` };
  const client = new RemoteHttpEmbeddings({ url: embedUrl(entry.endpoint), model: entry.model, timeoutMs: TEST_TIMEOUT_MS, retryDelayMs: 0 });
  const errors: string[] = [];
  result.health = await client.health();
  if (!result.health) errors.push('GET /health did not answer 2xx');
  const info = await client.info();
  if (info) {
    result.infoAvailable = true;
    result.contract = info.contract;
    result.models = info.models.map((model) => model.name);
    result.dimension = info.models.find((model) => model.name === entry.model)?.dimensions ?? (info.models.length === 1 ? info.models[0].dimensions : undefined);
  }
  const started = performance.now();
  try {
    const vectors = await client.embed([PROBE_TEXT], 'query');
    result.latencyMs = Math.round(performance.now() - started);
    result.embedOk = true;
    result.dimension = vectors[0]?.length ?? result.dimension;
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  result.reachable = result.health || result.embedOk;
  if (errors.length && !result.embedOk) result.error = errors.join('; ');
  return result;
}

export const embedderRegistry = { register: registerEmbedder, unregister: unregisterEmbedder, list: listEmbedders, get: getEmbedder, test: testEmbedder };
export type EmbedderRegistry = typeof embedderRegistry;
