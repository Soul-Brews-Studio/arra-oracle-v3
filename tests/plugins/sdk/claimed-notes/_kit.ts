/** Notes of several spaces, their jobs, and a worker in the order of the published arra-indexer-daemon: claim, docText (null = gone: complete), embed, write, complete. */
import { afterAll, afterEach, beforeAll, beforeEach } from 'bun:test';
import { createHost } from '@/plugins/sdk/host.ts';
import { asOwner } from '@/plugins/standing.ts';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import type { PluginHost } from '@/plugins/sdk/types.ts';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';

export const newHost = (write = ['indexing', 'vector']): PluginHost =>
  createHost({ name: 'worker', version: '1.0.0', dir: '/worker', config: {}, host: { needs: ['indexing', 'vector'], write } });

/** The job list of the owner and of a worker from init: every space. */
export const ownersList = (host: PluginHost) => asOwner(() => host.indexing!.list());

export function useNotes() {
  const kit = {} as {
    env: Awaited<ReturnType<typeof openSdkTestDb>>;
    /** What the vector store holds, by id. */
    stored: ReturnType<typeof stampedStore>;
    note(id: string, space: string): void;
    job(id: string, docId: string): void;
    row(id: string): { status: string; attempts: number; error: string | null };
    run(sql: string, ...args: string[]): void;
  };
  const saved = process.env.ORACLE_PRIVATE_SPACES;
  beforeAll(async () => {
    kit.env = await openSdkTestDb();
    const { sqlite } = kit.env.dbMod;
    kit.note = (id, space) => {
      sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, 1, 1)').run(space, space, 'active');
      sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)").run(id, space, `ψ/${id}.md`);
      sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `words of ${id}`, '');
    };
    let at = 0;
    kit.job = (id, docId) => { sqlite.prepare("INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status, attempts, created_at) VALUES (?, ?, 'm', 'c', 'pending', 0, ?)").run(id, docId, at += 1); };
    kit.row = (id) => sqlite.prepare('SELECT status, attempts, error FROM indexing_jobs WHERE id = ?').get(id) as ReturnType<typeof kit.row>;
    kit.run = (sql, ...args) => { sqlite.prepare(sql).run(...args); };
  });
  beforeEach(() => { delete process.env.ORACLE_PRIVATE_SPACES; kit.stored = stampedStore({}); });
  afterEach(() => {
    for (const table of ['indexing_jobs', 'oracle_documents', 'oracle_fts']) kit.run(`DELETE FROM ${table}`);
    if (saved === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = saved;
  });
  afterAll(() => { setHostVectorBackend(null); kit.env.close(); });
  return kit;
}

/** One batch, as the published worker does it. Gives back the texts that went to the embedder. */
export async function workBatch(host: PluginHost, between: () => void = () => {}): Promise<string[]> {
  const indexing = host.indexing!, vector = host.vector!;
  const ready: Array<{ id: string; docId: string; claimedAt: number; text: string }> = [];
  for (const job of await indexing.claim('m', 10)) {
    try {
      const text = await indexing.docText(job.docId);
      if (text === null) await indexing.complete(job.id, job.claimedAt); else ready.push({ ...job, text });
    } catch (error) { await indexing.fail(job.id, (error as Error).message, job.claimedAt); }
  }
  if (ready.length === 0) return [];
  const texts = ready.map((job) => job.text);
  const vectors = await vector.embed(texts, { model: 'm', type: 'passage' });
  between();
  const store = await vector.connect('m');
  const rows = ready.map((job, i) => ({ id: job.docId, document: job.text, metadata: { id: job.docId }, vector: vectors[i] }));
  const failed = new Map<string, string>();
  try { await store.addDocuments(rows); } catch { // the published worker writes one by one after a failed batch
    for (const row of rows) try { await store.addDocuments([row]); } catch (error) { failed.set(row.id, (error as Error).message); }
  }
  for (const job of ready) {
    if (failed.has(job.docId)) await indexing.fail(job.id, failed.get(job.docId)!, job.claimedAt); else await indexing.complete(job.id, job.claimedAt);
  }
  return texts;
}
