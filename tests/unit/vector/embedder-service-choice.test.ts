import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';
import { selectEmbedderService } from '@/vector/embedder-service-choice.ts';
import { withEmbedderIdentityGuard } from '@/vector/embedder-identity.ts';
import { EmbeddingUnavailableError } from '@/vector/embedding-backends.ts';
import { createEmbedderForModel, type EmbeddingModelConfig } from '@/vector/factory.ts';
import type { VectorStoreAdapter } from '@/vector/types.ts';

const saved = process.env.ORACLE_DATA_DIR;
const savedPolicy = process.env.ORACLE_VECTOR_IDENTITY_MISMATCH;
const made: string[] = [];
const stops: Array<() => void> = [];
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'embedder-service-choice-')); made.push(dir);
  process.env.ORACLE_DATA_DIR = dir;
  delete process.env.ORACLE_VECTOR_IDENTITY_MISMATCH;
});
afterAll(() => {
  for (const stop of stops) stop();
  for (const d of made) rmSync(d, { recursive: true, force: true });
  if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved;
  if (savedPolicy === undefined) delete process.env.ORACLE_VECTOR_IDENTITY_MISMATCH; else process.env.ORACLE_VECTOR_IDENTITY_MISMATCH = savedPolicy;
});

function service(name: string, options: Parameters<typeof fakeEmbedder>[0] = {}) {
  const fake = fakeEmbedder(options);
  stops.push(fake.stop);
  registerEmbedder({ name, endpoint: fake.endpoint, model: 'm' });
  return fake;
}
const preset = (collection: string, embedder: EmbeddingModelConfig['embedder']): EmbeddingModelConfig =>
  ({ collection, model: 'm', adapter: 'sqlite-vec', provider: 'ollama', embedder });
const embedRequests = (fake: ReturnType<typeof fakeEmbedder>) => fake.requests.filter((r) => r.path === '/embed');

describe('a collection chooses its embedding service', () => {
  it('two services, two collections: each collection embeds through its own service', async () => {
    const a = service('svc-a', { dimensions: 4, fill: 1 });
    const b = service('svc-b', { dimensions: 8, fill: 2 });
    const one = createEmbedderForModel(preset('col_a', { service: 'svc-a' }));
    const two = createEmbedderForModel(preset('col_b', { service: 'svc-b' }));
    expect(await one.embed(['x', 'y'], 'passage')).toEqual([[1, 1, 1, 1], [1, 1, 1, 1]]);
    expect(await two.embed(['x'], 'query')).toEqual([Array(8).fill(2)]);
    expect(embedRequests(a)).toHaveLength(1);
    expect(embedRequests(b)).toHaveLength(1);
    expect(embedRequests(a)[0].body).toMatchObject({ texts: ['x', 'y'], type: 'passage', model: 'm' });
    expect(one.dimensions).toBe(4);
    expect(two.dimensions).toBe(8);
  });

  it('the model comes from the collection, else from the service', async () => {
    const fake = service('svc', { dimensions: 3, models: [{ name: 'm', dimensions: 3 }, { name: 'other', dimensions: 3 }] });
    await createEmbedderForModel(preset('c1', { service: 'svc', model: 'other' })).embed(['x']);
    expect(embedRequests(fake)[0].body.model).toBe('other');
    const noModel = { collection: 'c2', adapter: 'sqlite-vec', embedder: { service: 'svc' } } as unknown as EmbeddingModelConfig;
    await createEmbedderForModel({ ...noModel, model: undefined as unknown as string }).embed(['x']);
    expect(embedRequests(fake)[1].body.model).toBe('m');
  });

  it('a service without /info still embeds', async () => {
    service('plain', { dimensions: 5, models: null });
    expect(await createEmbedderForModel(preset('c', { service: 'plain' })).embed(['x'])).toEqual([Array(5).fill(1)]);
  });

  it('a collection without service keeps the old path', () => {
    const embedder = createEmbedderForModel(preset('c', { backend: 'ollama', model: 'm' }));
    expect(embedder.name).toBe('ollama');
    expect(embedder.resolveDimensions).toBeUndefined();
  });

  it('a missing service errors by name, as an embedder failure (search falls back to FTS5)', async () => {
    const embedder = createEmbedderForModel(preset('c', { service: 'ghost' }));
    const error = await embedder.embed(['x']).catch((e) => e);
    expect(error).toBeInstanceOf(EmbeddingUnavailableError);
    expect(error.message).toContain('embedder service "ghost" is not registered');
    expect(error.message).toContain('collection "c"');
  });

  it('a disabled service errors by name and receives no request', async () => {
    const fake = service('off', {});
    registerEmbedder({ name: 'off', endpoint: fake.endpoint, enabled: false });
    const error = await createEmbedderForModel(preset('c', { service: 'off' })).embed(['x']).catch((e) => e);
    expect(error.message).toContain('embedder service "off" is disabled');
    expect(fake.requests).toHaveLength(0);
  });
});

describe('the identity guard reads /info', () => {
  it('a recorded dimension on the collection that differs from /info is refused with both numbers, before any embed', async () => {
    const fake = service('svc', { dimensions: 1024, models: [{ name: 'm', dimensions: 1024 }] });
    const embedder = createEmbedderForModel(preset('c', { service: 'svc', dimensions: 768 }));
    const error = await embedder.embed(['x']).catch((e) => e);
    expect(error.message).toContain('1024');
    expect(error.message).toContain('768');
    expect(error.message).toContain('Nothing was written');
    expect(embedRequests(fake)).toHaveLength(0);
  });

  it('a persisted index of another dimension is refused at connect time and the identity file is not touched', async () => {
    const registryPath = join(dir, 'identity.json');
    const adapter = { connect: async () => {}, ensureCollection: async () => {}, deleteCollection: async () => {} } as unknown as VectorStoreAdapter;
    const guarded = (embedder: ReturnType<typeof createEmbedderForModel>) => withEmbedderIdentityGuard({ ...adapter }, { adapterName: 'sqlite-vec', collectionName: 'c', embedder, modelName: 'm', registryPath });
    service('small', { dimensions: 4, models: [{ name: 'm', dimensions: 4 }] });
    await guarded(createEmbedderForModel(preset('c', { service: 'small' }))).connect(); // first use records m / 4
    const recorded = readFileSync(registryPath, 'utf8');
    expect(recorded).toContain('"dimension": 4');
    service('big', { dimensions: 8, models: [{ name: 'm', dimensions: 8 }] });
    const refusal = await guarded(createEmbedderForModel(preset('c', { service: 'big' }))).connect().catch((e) => e);
    expect(refusal.message).toContain('4 dims');
    expect(refusal.message).toContain('8 dims');
    expect(readFileSync(registryPath, 'utf8')).toBe(recorded);
  });

  it('selectEmbedderService: ok picks the service, a mismatch states both numbers, an unknown service names itself, "" clears', async () => {
    service('svc', { dimensions: 1024, models: [{ name: 'm', dimensions: 1024 }] });
    expect(await selectEmbedderService('c', { model: 'm', embedder: { backend: 'ollama', dimensions: 1024 } }, 'svc')).toEqual({ backend: 'ollama', dimensions: 1024, service: 'svc' });
    const mismatch = await selectEmbedderService('c', { model: 'm', embedder: { dimensions: 768 } }, 'svc').catch((e) => e);
    expect(mismatch.message).toContain('1024');
    expect(mismatch.message).toContain('768');
    const unknown = await selectEmbedderService('c', { model: 'm' }, 'ghost').catch((e) => e);
    expect(unknown.message).toContain('"ghost"');
    expect(await selectEmbedderService('c', { model: 'm', embedder: { service: 'svc', backend: 'ollama' } }, '')).toEqual({ backend: 'ollama' });
  });
});
