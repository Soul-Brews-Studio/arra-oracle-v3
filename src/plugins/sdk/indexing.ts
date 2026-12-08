/**
 * `host.indexing.enqueue(docIds, models?)` (#3153): core's own `enqueueIndexJob` (src/indexer/jobs.ts), so a plugin never
 * writes `indexing_jobs` (a core table `host.db` refuses). One `pending` job per document and model for the indexer
 * worker to claim; `models` are keys of `host.vector.models()` and default to all of them, as `oracle_learn` does.
 * Only documents of the active tenant that exist are queued; the rest, and a job that failed to insert, come back in
 * `errors` and never stop the others. A document that already has a `pending` or `claimed` job for a model is not queued
 * again for it (`skipped` counts those), the rule `host.documents.index` (#3145) follows. That call stores a ψ/learn file
 * and queues it; this one is the lower call, for documents a plugin has already written some other way.
 */
import { currentTenantId } from '@/middleware/tenant.ts';
import { configuredVectorModels } from './vector.ts';
import type { HostIndexed, HostIndexing } from './types.ts';

export const MAX_ENQUEUE_IDS = 1000;
const CHUNK = 500;

export function createHostIndexing(): HostIndexing {
  return {
    enqueue: async (docIds, models) => {
      if (!Array.isArray(docIds) || docIds.some((id) => typeof id !== 'string' || !id)) throw new Error('host.indexing.enqueue needs an array of document ids');
      const ids = [...new Set(docIds)];
      if (ids.length > MAX_ENQUEUE_IDS) throw new Error(`host.indexing.enqueue takes up to ${MAX_ENQUEUE_IDS} ids, got ${ids.length}`);
      const registry = await configuredVectorModels();
      const unknown = (models ?? []).filter((key) => !registry[key]);
      if (unknown.length) throw new Error(`host.indexing.enqueue: no embedding model ${unknown.map((key) => `"${key}"`).join(', ')} (configured: ${Object.keys(registry).join(', ') || 'none'})`);
      const [{ sqlite }, { enqueueIndexJob }] = await Promise.all([import('@/db/index.ts'), import('@/indexer/jobs.ts')]);
      const tenant = currentTenantId();
      const found = new Set<string>();
      for (let i = 0; i < ids.length; i += CHUNK) {
        const part = ids.slice(i, i + CHUNK);
        const marks = part.map(() => '?').join(',');
        const rows = sqlite.query(`SELECT id FROM oracle_documents WHERE id IN (${marks})${tenant ? ' AND tenant_id = ?' : ''}`).all(...part, ...(tenant ? [tenant] : [])) as Array<{ id: string }>;
        for (const row of rows) found.add(row.id);
      }
      const jobs: HostIndexed[] = []; const errors: string[] = []; let skipped = 0;
      const targets = models?.length ? [...new Set(models)] : Object.keys(registry);
      const active = sqlite.query(`SELECT COUNT(*) AS n FROM indexing_jobs WHERE doc_id = ? AND model_key = ? AND status IN ('pending', 'claimed')`);
      for (const docId of ids) {
        if (!found.has(docId)) { errors.push(`${docId}: no such document${tenant ? ` in tenant ${tenant}` : ''}`); continue; }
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
