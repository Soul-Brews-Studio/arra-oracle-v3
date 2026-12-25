/**
 * `host.documents.index` (#3145): store the documents of one ψ/learn Markdown file and queue their vector jobs.
 *
 * It exists because a plugin cannot do this itself: `oracle_documents`, `oracle_fts` and `indexing_jobs` are core's tables
 * and `host.db` refuses writes to them. The code is what core's `FileWatcherService` ran per file (same functions, same
 * order): `readPsiLearnDocuments` + `storeSqliteDocuments`, then `enqueueIndexJob` for each stored document that has no
 * `pending` or `claimed` job yet, one job per vector model. A failure to resolve models or to queue one document does not
 * undo the stored documents: it is reported in `errors` and the rest goes on.
 */
import path from 'node:path';
import type { HostIndexResult } from './types.ts';

type Models = Record<string, { collection: string }>;
let modelsOverride: (() => Models) | null = null;
/** Tests: the model registry to queue for, instead of the configured one. */
export function setHostIndexModels(models: (() => Models) | null): void { modelsOverride = models; }
/** The models a stored document is queued for: the test override, else core's configured ones (documents.put uses it too). */
export async function hostIndexModels(): Promise<Models> {
  return (modelsOverride ?? (await import('@/vector/factory.ts')).getEmbeddingModels)();
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function indexLearnFile(file: string, opts: { repoRoot?: string } = {}): Promise<HostIndexResult> {
  const [{ sqlite }, { REPO_ROOT }, source, jobs, vector] = await Promise.all([
    import('@/db/index.ts'),
    import('@/config.ts'),
    import('@/indexer/learn-doc-source.ts'),
    import('@/indexer/jobs.ts'),
    import('@/vector/factory.ts'),
  ]);
  const repoRoot = path.resolve(opts.repoRoot || process.env.ORACLE_REPO_ROOT || REPO_ROOT);
  const filePath = path.resolve(file);
  if (!source.isMarkdownFile(filePath) || !source.isPsiLearnSource(source.normalizeSourceFile(repoRoot, filePath))) {
    throw new Error(`not a ψ/learn markdown file under ${repoRoot}: ${file}`);
  }
  const ids = source.storeSqliteDocuments(sqlite, source.readPsiLearnDocuments(repoRoot, filePath), (await import('@/tiers/store.ts')).loadOverrides(repoRoot));
  const errors: string[] = [];
  let models: Models;
  try { models = (modelsOverride ?? vector.getEmbeddingModels)(); } catch (error) {
    return { ids, jobs: 0, errors: [`failed to resolve vector models: ${message(error)}`] };
  }
  const active = sqlite.query<{ count: number }, [string]>(
    `SELECT COUNT(*) AS count FROM indexing_jobs WHERE doc_id = ? AND status IN ('pending', 'claimed')`,
  );
  let queued = 0;
  for (const id of ids) {
    try {
      if ((active.get(id)?.count ?? 0) > 0) continue;
      queued += jobs.enqueueIndexJob(sqlite, { docId: id, models }).length;
    } catch (error) { errors.push(`failed to enqueue vector jobs for ${id}: ${message(error)}`); }
  }
  return { ids, jobs: queued, errors };
}
