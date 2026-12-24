/** host.indexing, the worker's half (#3156): claim, complete, fail, prune, list, depth, docText. One thin call each onto core's jobs.ts. */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHost } from '@/plugins/sdk/host.ts';
import { createHostIndexing, MAX_CLAIM } from '@/plugins/sdk/indexing.ts';
import { createHostVector, setHostVectorBackend, type HostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
type Row = { id: string; status: string; attempts: number; error: string | null; claimed_at: number | null; finished_at: number | null };
const rows = () => env.dbMod.sqlite.prepare('SELECT id, status, attempts, error, claimed_at, finished_at FROM indexing_jobs ORDER BY created_at, id').all() as Row[];
const row = (id: string) => rows().find((r) => r.id === id)!;
const put = (id: string, o: Partial<{ doc: string; model: string; status: string; at: number; attempts: number; claimed: number | null; finished: number | null; error: string | null }> = {}) =>
  env.dbMod.sqlite.prepare('INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at, claimed_at, finished_at, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, o.doc ?? 'doc-widget', o.model ?? 'a', `col_${o.model ?? 'a'}`, o.status ?? 'pending', o.attempts ?? 0, o.at ?? 1, o.claimed ?? null, o.finished ?? null, o.error ?? null);
const worker = () => createHostIndexing('indexer', true);
const reader = () => createHostIndexing('viewer', false);

beforeAll(async () => { env = await openSdkTestDb(); });
beforeEach(() => env.dbMod.sqlite.exec('DELETE FROM indexing_jobs'));
afterAll(() => env.close());

describe('the write grant', () => {
  const make = (host: { needs: string[]; write?: string[] }) => createHost({ name: 'p', version: '1', dir: '/p', config: {}, host }).indexing!;

  test('claim, complete, fail and prune need write: ["indexing"]; list, depth and docText do not', async () => {
    put('j1');
    const open = make({ needs: ['indexing'] });
    for (const call of [() => open.claim('a'), () => open.complete('j1'), () => open.fail('j1', 'x'), () => open.prune()]) {
      await expect(call()).rejects.toThrow('plugin p cannot claim or finish jobs: add "host": { "write": ["indexing"] }');
    }
    expect(row('j1').status).toBe('pending');
    expect((await open.list()).map((j) => j.id)).toEqual(['j1']);
    expect(await open.depth()).toEqual({ a: 1 });
    expect(await open.docText('doc-widget')).toContain('Widget handbook');
    expect((await make({ needs: ['indexing'], write: ['indexing'] }).claim('a')).map((j) => j.id)).toEqual(['j1']);
  });
});

describe('claim', () => {
  test('oldest first, one model only, each claimed atomically with its lease token', async () => {
    put('j1', { at: 3 }); put('j2', { at: 1 }); put('j3', { at: 2 }); put('other', { model: 'b', at: 0 });
    const first = await worker().claim('a', 2);
    expect(first.map((j) => [j.id, j.docId, j.modelKey, j.collection, j.attempts])).toEqual([['j2', 'doc-widget', 'a', 'col_a', 1], ['j3', 'doc-widget', 'a', 'col_a', 1]]);
    for (const job of first) expect(job.claimedAt).toBe(row(job.id).claimed_at!);
    expect(rows().map((r) => `${r.id}:${r.status}`)).toEqual(['other:pending', 'j2:claimed', 'j3:claimed', 'j1:pending']);
    expect((await worker().claim('a', 5)).map((j) => j.id)).toEqual(['j1']);
    expect(await worker().claim('a')).toEqual([]);
  });

  test('the default is one job', async () => {
    put('j1', { at: 1 }); put('j2', { at: 2 });
    expect((await worker().claim('a')).map((j) => j.id)).toEqual(['j1']);
  });

  test('leaseMs: a claim older than it is taken over (attempts + 1), a younger one is not; the default is ten minutes', async () => {
    put('j1', { status: 'claimed', attempts: 1, claimed: Date.now() - 60_000 });
    expect(await worker().claim('a')).toEqual([]);
    expect(await worker().claim('a', 1, 120_000)).toEqual([]);
    const taken = await worker().claim('a', 1, 30_000);
    expect(taken.map((j) => [j.id, j.attempts])).toEqual([['j1', 2]]);
    put('j2', { status: 'claimed', attempts: 1, claimed: Date.now() - 11 * 60_000, at: 2 });
    expect((await worker().claim('a')).map((j) => j.id)).toEqual(['j2']);
  });

  test('an error comes back only after its backoff, and a job that failed five times never', async () => {
    const now = Date.now();
    put('fresh', { status: 'error', attempts: 1, finished: now, error: 'boom', at: 1 });
    put('waited', { status: 'error', attempts: 1, finished: now - 31_000, error: 'boom', at: 2 });
    put('dead', { status: 'error', attempts: 5, finished: now - 3_600_000, error: 'boom', at: 3 });
    put('cancelled', { status: 'error', attempts: 1, finished: now - 3_600_000, error: 'cancelled by CLI', at: 4 });
    expect((await worker().claim('a', 10)).map((j) => j.id)).toEqual(['waited']);
  });

  test('refuses what is not a model, a count in range or a sane lease, and claims nothing', async () => {
    put('j1');
    await expect(worker().claim('')).rejects.toThrow('needs a non-empty string');
    for (const limit of [0, -1, 1.5, MAX_CLAIM + 1]) await expect(worker().claim('a', limit)).rejects.toThrow('takes 1 to 100 jobs');
    for (const lease of [0, -5, 1.5, 24 * 60 * 60_000 + 1]) await expect(worker().claim('a', 1, lease)).rejects.toThrow('the lease');
    expect(row('j1').status).toBe('pending');
  });
});

describe('complete and fail', () => {
  test('complete marks the job done and clears the error; a stale lease writes nothing', async () => {
    put('j1', { status: 'claimed', attempts: 1, claimed: 1000, error: 'old' });
    expect(await worker().complete('j1', 999)).toBe(false);
    expect(row('j1').status).toBe('claimed');
    expect(await worker().complete('j1', 1000)).toBe(true);
    expect(row('j1')).toMatchObject({ status: 'done', error: null });
    expect(row('j1').finished_at).toBeGreaterThan(0);
    expect(await worker().complete('j1', 1000)).toBe(false); // no longer claimed
    expect(await worker().complete('missing')).toBe(false);
  });

  test('without claimedAt the lease is not checked', async () => {
    put('j1', { status: 'claimed', attempts: 1, claimed: 1000 });
    expect(await worker().complete('j1')).toBe(true);
  });

  test('fail keeps the row with the error and the attempt count, and the job waits out its backoff', async () => {
    put('j1');
    const [job] = await worker().claim('a');
    expect(await worker().fail('j1', 'ollama down', job.claimedAt + 1)).toBe(false);
    expect(await worker().fail('j1', 'ollama down', job.claimedAt)).toBe(true);
    expect(row('j1')).toMatchObject({ status: 'error', error: 'ollama down', attempts: 1 });
    expect(await worker().claim('a')).toEqual([]); // 30 s backoff
    env.dbMod.sqlite.exec('UPDATE indexing_jobs SET finished_at = finished_at - 31000');
    expect((await worker().claim('a')).map((j) => [j.id, j.attempts])).toEqual([['j1', 2]]);
  });
});

describe('prune, list, depth', () => {
  test('prune deletes only done jobs older than keepMs and says how many', async () => {
    const now = Date.now();
    put('old', { status: 'done', finished: now - 8 * 86_400_000 }); put('new', { status: 'done', finished: now - 1000 });
    put('stuck', { status: 'error', finished: now - 9 * 86_400_000 }); put('wait');
    expect(await worker().prune()).toBe(1); // the default is seven days
    expect(rows().map((r) => r.id).sort()).toEqual(['new', 'stuck', 'wait']);
    expect(await worker().prune(500)).toBe(1);
    expect(rows().map((r) => r.id).sort()).toEqual(['stuck', 'wait']);
    await expect(worker().prune(-1)).rejects.toThrow('keepMs');
  });

  test('list: newest first, filtered by status and model, limited', async () => {
    put('a1', { at: 1 }); put('a2', { at: 2, status: 'done' }); put('b1', { at: 3, model: 'b' }); put('a3', { at: 4 });
    expect((await reader().list()).map((j) => j.id)).toEqual(['a3', 'b1', 'a2', 'a1']);
    expect((await reader().list({ status: 'pending', modelKey: 'a' })).map((j) => j.id)).toEqual(['a3', 'a1']);
    expect((await reader().list({ limit: 2 })).map((j) => j.id)).toEqual(['a3', 'b1']);
    expect((await reader().list({ modelKey: 'zzz' }))).toEqual([]);
    expect((await runWithTenant('default', () => reader().list())).map((j) => j.id)).toEqual(['a3', 'b1', 'a2', 'a1']); // the space of the request, and only that one
    expect(await runWithTenant('zz-blue', () => reader().list())).toEqual([]);
    expect(Object.keys((await reader().list({ limit: 1 }))[0])).toEqual(['id', 'doc_id', 'model_key', 'collection', 'status', 'attempts', 'created_at', 'claimed_at', 'finished_at', 'error']);
    for (const limit of [0, 1001, 1.5]) await expect(reader().list({ limit })).rejects.toThrow('limit must be an integer from 1 to 1000');
  });

  test('depth: pending plus claimed per model, never done or error; a model with none is absent', async () => {
    put('1'); put('2', { status: 'claimed' }); put('3', { status: 'done' }); put('4', { status: 'error' }); put('5', { model: 'b' });
    expect(await reader().depth()).toEqual({ a: 2, b: 1 });
    expect(await reader().depth('a')).toEqual({ a: 2 });
    expect(await reader().depth('nope')).toEqual({});
  });
});

describe('docText', () => {
  test('the stored original, or null when the document is gone', async () => {
    expect(await reader().docText('doc-widget')).toBe('Widget handbook\nThe widget is blue.');
    expect(await reader().docText('ghost')).toBeNull();
  });

  test('the unsegmented original wins over the segmented FTS text, as core\'s own lookup', async () => {
    env.dbMod.sqlite.prepare('INSERT INTO oracle_document_content (id, content) VALUES (?, ?)').run('doc-other', 'ภาษาไทย original');
    expect(await reader().docText('doc-other')).toBe('ภาษาไทย original');
  });

  test('inside a tenant another tenant\'s document is null', async () => {
    const now = Date.now();
    env.dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('acme', 'acme', 'active', now, now);
    expect(await runWithTenant('acme', () => reader().docText('doc-widget'))).toBeNull();
    expect(await reader().docText('doc-widget')).toContain('Widget');
  });
});

describe('host.vector addDocuments with a precomputed vector', () => {
  test('the vector reaches the store, and the collection is ensured once per store', async () => {
    const calls: unknown[][] = [];
    const store = { query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }), addDocuments: async (docs: unknown) => { calls.push(['add', docs]); }, getMetadataByIds: async () => ({ ids: [], metadatas: [] }), ensureCollection: async () => { calls.push(['ensure']); } };
    setHostVectorBackend({ models: () => ({ a: { collection: 'col_a', model: 'm' } }), store: async () => store, embedder: () => ({ embed: async () => [[1]] }) } as unknown as HostVectorBackend);
    try {
      const connected = await createHostVector('indexer', true).connect('a');
      await connected.addDocuments([{ id: 'd1', document: 'text', metadata: { id: 'd1' }, vector: [0.5, 0.25] }]);
      await connected.addDocuments([{ id: 'd2', document: 'text', metadata: { id: 'd2' }, vector: [1] }]);
      expect(calls.map((c) => c[0])).toEqual(['ensure', 'add', 'add']);
      expect((calls[1][1] as Array<{ vector: number[] }>)[0].vector).toEqual([0.5, 0.25]);
    } finally { setHostVectorBackend(null); }
  });
});
