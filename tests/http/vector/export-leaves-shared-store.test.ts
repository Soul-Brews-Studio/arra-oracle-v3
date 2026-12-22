/**
 * GET /api/vector/export (and its progress stream) used to close the store it dumped, and by default that is the SHARED cached one
 * (`getVectorStoreByModel`): every later caller of that store (`host.vector.connect`, so the export plugin's import, a plugin's
 * `search`) then failed with "sqlite-vec not connected" until a restart. Found with the arra-export plugin (#3146): an import answered
 * 200 first and 500 after any dump. The export now dumps through a store of its own.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { vectorExportRoutes } from './_clusters.ts';

const dir = mkdtempSync(join(tmpdir(), 'arra-export-shared-store-'));
const saved = process.env.ORACLE_DATA_DIR;
// A made-up embedder: the test is about the store, so it needs no Ollama and can fail only for its own reason.
const embedder = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async (req) => Response.json({ embeddings: ((await req.json()) as { input: string[] }).input.map(() => Array.from({ length: 1024 }, (_, i) => (i % 7) / 7)) }) });
beforeAll(() => { process.env.ORACLE_DATA_DIR = dir; process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${embedder.port}`; });
afterAll(async () => {
  const { closeCachedVectorStores } = await import('@/vector/factory.ts');
  await closeCachedVectorStores();
  embedder.stop(true);
  process.env.OLLAMA_BASE_URL = '';
  if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

describe('a vector export leaves the shared store connected', () => {
  test('the cached store still answers after GET /api/vector/export, and after the progress stream', async () => {
    const { ensureVectorStoreConnected } = await import('@/vector/factory.ts');
    const shared = await ensureVectorStoreConnected('bge-m3');
    await shared.ensureCollection();
    const write = (id: string) => shared.addDocuments([{ id, document: `doc ${id}`, metadata: {} }]);   // throws "not connected" on a closed store
    await write('before');
    // counted by hand, whatever the engine: a closed store may open itself again on the next write, and the write then passes
    let closes = 0;
    const close = shared.close.bind(shared);
    shared.close = async () => { closes += 1; await close(); };

    const app = new Elysia().use(vectorExportRoutes({}));
    const dump = await app.handle(new Request('http://local/api/vector/export?collection=bge-m3&format=json'));
    expect(dump.status).toBe(200);
    expect(JSON.parse(await dump.text()).map((row: { id: string }) => row.id)).toEqual(['before']);
    await write('after-dump');

    const progress = await app.handle(new Request('http://local/api/vector/export/progress?collection=bge-m3'));
    expect(await progress.text()).toContain('event: complete');
    await write('after-progress');
    expect(closes).toBe(0);
    shared.close = close;
  });
});
