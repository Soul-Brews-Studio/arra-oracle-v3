/**
 * `host.indexing` (#3153, #3156): core's job queue (`indexing_jobs`), so a plugin never writes the table (a core table
 * `host.db` refuses). `enqueue` is open to every plugin that needs `indexing`; the worker half (`claim`, `complete`,
 * `fail`, `prune`) needs `host.write: ["indexing"]` too, and `list`, `depth` and `docText` only read. Each is one call onto
 * `src/indexer/jobs.ts` and `jobs-queue.ts`, so the SQL, the lease, the backoff and the dead-sweep stay core's.
 *
 * `host.indexing.enqueue(docIds, models?)` (#3153): core's own `enqueueIndexJob` (src/indexer/jobs.ts), so a plugin never
 * writes `indexing_jobs` (a core table `host.db` refuses). One `pending` job per document and model for the indexer
 * worker to claim; `models` are keys of `host.vector.models()` and default to all of them, as `oracle_learn` does.
 * Only documents of the active tenant that exist are queued; the rest, and a job that failed to insert, come back in
 * `errors` and never stop the others. A document that already has a `pending` or `claimed` job for a model is not queued
 * again for it (`skipped` counts those), the rule `host.documents.index` (#3145) follows. That call stores a ψ/learn file
 * and queues it; this one is the lower call, for documents a plugin has already written some other way.
 *
 * A worker has no space of its own, a job has its note's: for a job this host has claimed, `docText` (and `host.vector`'s write)
 * act in the space of the note (claimed-notes.ts). `docText` answers null only for a note that is gone or was never the caller's to
 * see; a claimed note it may not give throws, so the worker fails the job instead of completing it with no vector.
 */
import { callerMay } from '../standing.ts';
import { DEFAULT_TENANT_ID, activeTenantId, currentTenantId } from '@/middleware/tenant.ts';
import { workSpace } from '@/middleware/server-work.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { ClaimedNotes, NOTE_ELSEWHERE, NOTE_PRIVATE, noteDeleted, noteIsClaimed, noteSpace, withoutPrivateNotes } from './claimed-notes.ts';
import { configuredVectorModels } from './vector.ts';
import type { HostIndexed, HostIndexing } from './types.ts';

export const MAX_ENQUEUE_IDS = 1000;
export const MAX_CLAIM = 100;
export const MAX_LEASE_MS = 24 * 60 * 60_000;
const CHUNK = 500;

async function core() {
  const [{ sqlite }, jobs, reads] = await Promise.all([import('@/db/index.ts'), import('@/indexer/jobs.ts'), import('@/indexer/jobs-queue.ts')]);
  return { sqlite, jobs, reads };
}
function text(value: unknown, call: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`host.indexing.${call} needs a non-empty string`);
  return value;
}
function wholeMs(value: unknown, call: string, what: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || (value as number) < 0) throw new Error(`host.indexing.${call}: ${what} must be a whole number of milliseconds, got ${JSON.stringify(value)}`);
  return value as number;
}

export function createHostIndexing(plugin = 'plugin', canWrite = false, claims = new ClaimedNotes()): HostIndexing {
  const write = () => { if (!canWrite) throw new Error(`plugin ${plugin} cannot claim or finish jobs: add "host": { "write": ["indexing"] } to its plugin.json`); };
  return {
    claim: async (modelKey, limit = 1, leaseMs) => {
      write();
      text(modelKey, 'claim');
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CLAIM) throw new Error(`host.indexing.claim takes 1 to ${MAX_CLAIM} jobs, got ${JSON.stringify(limit)}`);
      const ms = wholeMs(leaseMs, 'claim', 'the lease');
      if (ms !== undefined && (ms < 1 || ms > MAX_LEASE_MS)) throw new Error(`host.indexing.claim: the lease is 1 to ${MAX_LEASE_MS} ms, got ${ms}`);
      const { sqlite, jobs } = await core();
      const claimed = jobs.claimJobs(sqlite, modelKey, limit, Date.now(), ms); // one atomic UPDATE for all `limit` rows, so another worker never gets the same one
      claims.hold(sqlite, claimed);
      return claimed;
    },
    complete: async (jobId, claimedAt) => { write(); text(jobId, 'complete'); const { sqlite, jobs } = await core(); claims.release(jobId, claimedAt); return jobs.markJobDone(sqlite, jobId, claimedAt); },
    fail: async (jobId, error, claimedAt) => { write(); text(jobId, 'fail'); const { sqlite, jobs } = await core(); claims.release(jobId, claimedAt); return jobs.markJobError(sqlite, jobId, String(error), claimedAt); },
    prune: async (keepMs) => { write(); const ms = wholeMs(keepMs, 'prune', 'keepMs'); const { sqlite, jobs } = await core(); return jobs.pruneFinishedJobs(sqlite, Date.now(), ms); },
    list: async (filter = {}) => {
      const limit = filter.limit ?? 100;
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('host.indexing.list: limit must be an integer from 1 to 1000');
      const { sqlite, reads } = await core();
      // no space named is every open space for the owner and the server's own work only; anybody else gets the default space, as with enqueue and docText
      const space = currentTenantId() ?? (callerMay(false) ? undefined : DEFAULT_TENANT_ID);
      return withoutPrivateNotes(sqlite, reads.listJobs(sqlite, { status: filter.status, modelKey: filter.modelKey, limit, space }));
    },
    depth: async (modelKey) => { const { sqlite, reads } = await core(); return reads.queueDepth(sqlite, modelKey); },
    docText: async (docId) => {
      text(docId, 'docText');
      const { sqlite, reads } = await core();
      const space = noteSpace(sqlite, docId);
      if (space === undefined || noteDeleted(sqlite, docId)) return null; // gone
      if (claims.spaceOf(sqlite, docId) === undefined && space !== activeTenantId()) { // no tenant = the default tenant (#3313, #3328), never every tenant
        // A worker would take null for "gone" and complete the job. A request that names a space is told nothing about a note that is not its own, unless it was given the id by its own claim.
        if (claims.claimedInside(docId) || (canWrite && workSpace() === '' && noteIsClaimed(sqlite, docId))) throw new Error(NOTE_ELSEWHERE);
        return null;
      }
      if (isPrivateSpace(space)) throw new Error(NOTE_PRIVATE); // this is the text a job embeds, and a private note has no job (#3383)
      return reads.jobDocText(sqlite, docId);
    },
    enqueue: async (docIds, models) => {
      if (!Array.isArray(docIds) || docIds.some((id) => typeof id !== 'string' || !id)) throw new Error('host.indexing.enqueue needs an array of document ids');
      const ids = [...new Set(docIds)];
      if (ids.length > MAX_ENQUEUE_IDS) throw new Error(`host.indexing.enqueue takes up to ${MAX_ENQUEUE_IDS} ids, got ${ids.length}`);
      const registry = await configuredVectorModels();
      const unknown = (models ?? []).filter((key) => !registry[key]);
      if (unknown.length) throw new Error(`host.indexing.enqueue: no embedding model ${unknown.map((key) => `"${key}"`).join(', ')} (configured: ${Object.keys(registry).join(', ') || 'none'})`);
      const [{ sqlite }, { enqueueIndexJob }] = await Promise.all([import('@/db/index.ts'), import('@/indexer/jobs.ts')]);
      const tenant = activeTenantId();
      const found = new Set<string>();
      for (let i = 0; i < ids.length; i += CHUNK) {
        const part = ids.slice(i, i + CHUNK);
        const marks = part.map(() => '?').join(',');
        const rows = sqlite.query(`SELECT id FROM oracle_documents WHERE id IN (${marks}) AND tenant_id = ?`).all(...part, tenant) as Array<{ id: string }>;
        for (const row of rows) found.add(row.id);
      }
      const jobs: HostIndexed[] = []; const errors: string[] = []; let skipped = 0;
      const targets = models?.length ? [...new Set(models)] : Object.keys(registry);
      const active = sqlite.query(`SELECT COUNT(*) AS n FROM indexing_jobs WHERE doc_id = ? AND model_key = ? AND status IN ('pending', 'claimed')`);
      for (const docId of ids) {
        if (!found.has(docId)) { errors.push(`${docId}: no such document${currentTenantId() ? ` in tenant ${tenant}` : ''}`); continue; }
        for (const modelKey of targets) {
          try {
            if (((active.get(docId, modelKey) as { n: number } | null)?.n ?? 0) > 0) { skipped += 1; continue; }
            jobs.push(...enqueueIndexJob(sqlite, { docId, modelKey, models: registry }));
          } catch (error) { errors.push(`${docId} (${modelKey}): failed to enqueue: ${error instanceof Error ? error.message : String(error)}`); }
        }
      }
      return { jobs, skipped, errors };
    },
  };
}
