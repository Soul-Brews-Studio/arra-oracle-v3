/**
 * MCP door to the vector config (docs/design/plugin-embedder-vector.md, step 1): an Oracle can read which engine and
 * embedding model each collection uses, change one, and test it, the way a person does over HTTP. Thin callers like
 * ./menu.ts: in HTTP-proxy mode mcp-rest-map forwards them to /api/vector/config*; embedded, the handler sends the same
 * request to the same routes in-process, so the rules that run are always the routes' (src/routes/vector/).
 */
import type { ToolResponse } from './types.ts';
import { knownVectorEngineNames } from '@/vector/engine-registry.ts';

type Handle = { handle(request: Request): Promise<Response> };
let routes: Handle | null = null;

async function vectorApi(): Promise<Handle> {
  if (!routes) {
    const [{ Elysia }, get, update, test, ...embedders] = await Promise.all([
      import('elysia'),
      import('../routes/vector/config-get.ts'),
      import('../routes/vector/config-collection-update.ts'),
      import('../routes/vector/config-collection-test.ts'),
      import('../routes/vector/embedders-register.ts'),
      import('../routes/vector/embedders-test.ts'),
      import('../routes/vector/embedders-delete.ts'),
    ]);
    routes = embedders.reduce((app, route) => app.use(route.default), new Elysia().use(get.default).use(update.default).use(test.default));
  }
  return routes;
}

async function call(method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<ToolResponse> {
  const res = await (await vectorApi()).handle(new Request(`http://arra.local${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await res.text();
  return { content: [{ type: 'text', text }], ...(res.ok ? {} : { isError: true }) };
}

const collectionArg = { type: 'string', description: 'collection key, e.g. "bge-m3" (see oracle_vector_config)' };

export const vectorConfigToolDef = {
  name: 'oracle_vector_config',
  description: 'The vector search setup: every collection with its engine (adapter), embedding model, provider, endpoint, on/off, which one is primary, and its health; and `embedders`, the registered embedding services (name, endpoint, model, enabled). Change one with oracle_vector_set, check one with oracle_vector_test. Same as GET /api/vector/config.',
  inputSchema: { type: 'object', properties: {} },
};

export const vectorSetToolDef = {
  name: 'oracle_vector_set',
  // getters: read each time tools/list builds its answer, so an engine a plugin registers shows up without a restart (#3143)
  get description(): string { return `Change one vector collection and reload the stores: its engine (adapter: ${knownVectorEngineNames().join(', ')}; "proxy" = a store over HTTP speaking vector-proxy-v1 at endpoint), model, provider, endpoint, enabled, or primary=true to make it the one search uses first. Only the fields you send change. Changing model or provider does not re-embed old vectors: reindex that collection. Same as PUT /api/vector/config/:collection. Embedding services: embedderName + embedderEndpoint (+ embedderModel, embedderEnabled) registers one (POST /api/vector/embedders/register); embedderName + embedderRemove=true unregisters it; collection + embedderService="<name>" makes that collection embed through a registered service ("" clears; refused when the service's dimension differs from the one the collection records); collection + queryEmbedderService="<name>" embeds only that collection's QUERIES through another registered service serving the same model, so search does not wait on the document embedder ("" clears; refused unless it reports the same model and dimensions).`; },
  get inputSchema() { return {
    type: 'object',
    properties: {
      collection: collectionArg,
      adapter: { type: 'string', enum: knownVectorEngineNames() },
      model: { type: 'string', description: 'embedding model, e.g. bge-m3' },
      provider: { type: 'string', description: 'embedding provider, e.g. ollama' },
      endpoint: { type: 'string', description: 'engine URL for adapter "proxy" (or the engine a plugin registers)' },
      enabled: { type: 'boolean' },
      primary: { type: 'boolean', description: 'true: search uses this collection first' },
      embedderService: { type: 'string', description: 'name of a registered embedding service this collection embeds through; "" clears' },
      queryEmbedderService: { type: 'string', description: 'name of a registered embedding service (same model and dimensions) that embeds this collection\'s queries only; "" clears' },
      embedderName: { type: 'string', description: 'register or unregister the embedding service of this name (no collection needed)' },
      embedderEndpoint: { type: 'string', description: 'with embedderName: the service root URL, http(s), no credentials' },
      embedderModel: { type: 'string', description: 'with embedderName: the service\'s default model' },
      embedderEnabled: { type: 'boolean', description: 'with embedderName: false registers it switched off' },
      embedderRemove: { type: 'boolean', description: 'with embedderName: true unregisters it' },
    },
    required: [],
  }; },
};

export const vectorTestToolDef = {
  name: 'oracle_vector_test',
  description: 'Test one vector collection: can its engine be reached, does its index exist, how many vectors. Or, with embedderName, test a registered embedding service: reachable, dimension, latency, models. Run it after oracle_vector_set. Same as POST /api/vector/config/:collection/test (or /api/vector/embedders/:name/test).',
  inputSchema: {
    type: 'object',
    properties: { collection: collectionArg, embedderName: { type: 'string', description: 'a registered embedding service instead of a collection' } },
    required: [],
  },
};

const nameOf = (input: unknown): string => {
  const c = (input as { collection?: unknown } | null)?.collection;
  return typeof c === 'string' ? c.trim() : '';
};
const missing = (): ToolResponse => ({ content: [{ type: 'text', text: '{"error":"collection is required"}' }], isError: true });
const text = (input: unknown, key: string): string => {
  const v = (input as Record<string, unknown> | null)?.[key];
  return typeof v === 'string' ? v.trim() : '';
};
const err = (message: string): ToolResponse => ({ content: [{ type: 'text', text: JSON.stringify({ error: message }) }], isError: true });

export async function handleVectorConfig(): Promise<ToolResponse> {
  return call('GET', '/api/vector/config');
}

export async function handleVectorSet(input: unknown): Promise<ToolResponse> {
  const embedder = text(input, 'embedderName');
  if (embedder) {
    const o = input as Record<string, unknown>;
    if (o.embedderRemove === true) return call('DELETE', `/api/vector/embedders/${encodeURIComponent(embedder)}`);
    if (!text(input, 'embedderEndpoint')) return err('embedderEndpoint is required to register an embedding service (or pass embedderRemove=true)');
    return call('POST', '/api/vector/embedders/register', { name: embedder, endpoint: text(input, 'embedderEndpoint'), model: text(input, 'embedderModel') || undefined, enabled: o.embedderEnabled });
  }
  const collection = nameOf(input);
  if (!collection) return missing();
  const { collection: _c, ...update } = (input ?? {}) as Record<string, unknown>;
  return call('PUT', `/api/vector/config/${encodeURIComponent(collection)}`, update);
}

export async function handleVectorTest(input: unknown): Promise<ToolResponse> {
  const embedder = text(input, 'embedderName');
  if (embedder) return call('POST', `/api/vector/embedders/${encodeURIComponent(embedder)}/test`);
  const collection = nameOf(input);
  if (!collection) return missing();
  return call('POST', `/api/vector/config/${encodeURIComponent(collection)}/test`);
}
