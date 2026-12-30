import { t } from 'elysia';
import { createVectorStoreForModel, getEmbeddingModels } from '@/vector/factory.ts';
import { createDatabase } from '@/db/index.ts';
import { setIndexingStatus } from '@/indexer/status.ts';
import { DB_PATH, REPO_ROOT } from '@/config.ts';
import { activeTenantId, currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { otherTenantDocIds } from '@/indexer/other-tenants.ts';
import { replaceEntityLinks } from '@/search/entity-ranking.ts';
import { replaceDocumentPointers } from '@/search/pointer-index.ts';
import { entityCollectionName, entityDocumentsFor } from '@/vector/entities.ts';
import {
  applyVectorIndexPlan,
  loadVectorIndexManifest,
  planVectorIndex,
  writeVectorIndexManifest,
} from '@/indexer/vector-index-manifest.ts';
import type { IndexerConfig } from '@/types.ts';
import type { VectorDocument } from '@/vector/types.ts';
import { FTS_BY_ID } from '@/search/fts-lookup.ts';
import { privateIndexRefusal } from '@/indexer/private-index-refusal.ts';
import { manifestKeyFor, modelKeyHasTenantSep, TENANT_MANIFEST_SEP } from '@/vector/manifest-key.ts';
import { route } from '../route.ts';
import { openRows } from '@/indexer/closed-notes.ts';

/** One abort flag per space (#3388): a stop in one space never cancels another space's run, and a start never clears another's stop. */
const abortFlags = new Map<string, boolean>();
export function getAbortFlag(space: string = activeTenantId()) { return abortFlags.get(space) === true; }
export function setAbortFlag(v: boolean, space: string = activeTenantId()) { if (v) abortFlags.set(space, true); else abortFlags.delete(space); }

type Models = ReturnType<typeof getEmbeddingModels>;
type DatabaseConnection = ReturnType<typeof createDatabase>;
type VectorStoreFactory = typeof createVectorStoreForModel;

export interface StartRouteDeps {
  createDb?: (dbPath: string) => DatabaseConnection;
  createStore?: VectorStoreFactory;
  dbPath?: string;
  getModels?: () => Models;
  repoRoot?: string;
  runInBackground?: (task: Promise<void>) => void;
}

function chooseModel(models: Models, requested?: string): string | undefined {
  if (requested && models[requested]) return requested;
  if (models.nomic) return 'nomic';
  return Object.keys(models)[0];
}

function normalizeBatchSize(value: number | undefined, key: string): number {
  const fallback = key === 'nomic' ? 100 : 50;
  if (value === undefined || !Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(1000, Math.floor(value));
}

type IndexedRow = {
  id: string;
  tenant_id: string;
  type: string;
  content: string;
  source_file: string;
  concepts: string;
  project: string | null;
};

function vectorDoc(row: IndexedRow): VectorDocument {
  return {
    id: row.id,
    document: row.content,
    metadata: {
      type: row.type,
      source_file: row.source_file,
      concepts: row.concepts,
      tenant_id: row.tenant_id,
      ...(row.project && { project: row.project }),
    },
  };
}

export default route('POST /api/indexer/start', (app, path, deps: StartRouteDeps = {}) => {
  return app.post(path, async ({ body, set }) => {
    const refused = privateIndexRefusal();
    if (refused) { set.status = 409; return refused; }
    const { model, sourcePath, batchSize } = body;

    const models = (deps.getModels ?? getEmbeddingModels)();
    const key = chooseModel(models, model);
    if (!key) {
      set.status = 503;
      return { status: 'error', error: 'No embedding models configured' };
    }
    if (modelKeyHasTenantSep(key)) {
      set.status = 400;
      return { status: 'error', error: `model key "${key}" contains "${TENANT_MANIFEST_SEP}", which is reserved for per-space manifest keys` };
    }
    const preset = models[key];
    const batch = normalizeBatchSize(batchSize, key);

    const dbPath = deps.dbPath ?? DB_PATH;
    const repoRoot = sourcePath || deps.repoRoot || REPO_ROOT;
    // `named` only feeds runWithTenant and the manifest key. Every SQL line uses `tenantId`.
    const named = currentTenantId();
    const tenantId = activeTenantId();
    const conn = (deps.createDb ?? createDatabase)(dbPath);
    const { sqlite } = conn;
    const indexDb = conn.db ?? sqlite;
    const config: IndexerConfig = {
      repoRoot,
      dbPath,
      sourcePaths: {
        resonance: 'ψ/memory/resonance',
        learnings: 'ψ/memory/learnings',
        retrospectives: 'ψ/memory/retrospectives',
        distillations: 'ψ/memory/distillations',
        learn: 'ψ/learn',
      },
    };

    const storeFactory = deps.createStore ?? createVectorStoreForModel;
    // A named run writes the SHARED store (opened outside any tenant, so no tenants/<id>/ path): shared search reads only that
    // store. Its vectors carry tenant_id metadata and its manifest rows the tenant key, so the tenant filters keep working (#3388).
    const store = runWithTenant(undefined, () => storeFactory(preset));
    const entityStore = runWithTenant(undefined, () => storeFactory({ ...preset, collection: entityCollectionName(preset.collection) }));

    setAbortFlag(false, tenantId);

    const jobId = `idx-${Date.now()}`;

    // Run indexing in background
    const task = runWithTenant(named, async () => {
      try {
        const others = otherTenantDocIds(sqlite, tenantId);
        if (others.size > 0 && (!store.deleteDocuments || !entityStore.deleteDocuments)) {
          setIndexingStatus(indexDb, config, false, 0, 0, `this vector store cannot update in place; a run scoped to ${tenantId} would erase other spaces' vectors`, tenantId);
          return;
        }
        await store.connect();
        await entityStore.connect();
        await store.ensureCollection();
        await entityStore.ensureCollection();

        const rows = sqlite.prepare(`
        SELECT d.id, d.tenant_id, d.type, GROUP_CONCAT(f.content, '\n') as content,
          d.source_file, d.concepts, d.project, d.created_at
        FROM oracle_documents d
        JOIN ${FTS_BY_ID} f ON d.id = f.id
        WHERE d.tenant_id = ?${openRows(sqlite)}
        GROUP BY d.id
        ORDER BY d.created_at DESC
      `).all(tenantId) as IndexedRow[];

        const total = rows.length;
        setIndexingStatus(indexDb, config, true, 0, total, undefined, tenantId);

        const docs = rows.map(vectorDoc);
        // A named space keeps its own manifest rows, so its run never reads or rewrites the default space's.
        const manifestKey = manifestKeyFor(key, named);
        const previous = loadVectorIndexManifest(indexDb, manifestKey);
        const plan = planVectorIndex(docs, previous, manifestKey, { pruneStale: named === undefined, keepIds: others });
        const applied = await applyVectorIndexPlan(store, plan, {
          batchSize: batch,
          replaceBaseline: previous.size === 0 && docs.length > 0 && others.size === 0 && named === undefined,
          shouldAbort: () => getAbortFlag(tenantId),
          onProgress: (indexed) => setIndexingStatus(indexDb, config, true, indexed, total, undefined, tenantId),
        });

        if (applied.aborted) {
          setIndexingStatus(indexDb, config, false, applied.embedded, total, 'Cancelled by user', tenantId);
          return;
        }

        if (previous.size === 0 || plan.changedDocs.length > 0 || plan.staleIds.length > 0) {
          const entityPlan = planVectorIndex(docs.flatMap(entityDocumentsFor), new Map(), `${key}:entities`, { force: true });
          const entityApplied = await applyVectorIndexPlan(entityStore, entityPlan, {
            batchSize: batch,
            replaceBaseline: others.size === 0,
            shouldAbort: () => getAbortFlag(tenantId),
          });
          if (entityApplied.aborted) {
            setIndexingStatus(indexDb, config, false, applied.embedded, total, 'Cancelled by user', tenantId);
            return;
          }
          if (entityApplied.errors > 0) throw new Error(entityApplied.firstError ?? `${entityApplied.errors} entity vector batch(es) failed`);
        }

        if (plan.changedDocs.length > 0) {
          for (const doc of plan.changedDocs) {
            replaceEntityLinks(sqlite, {
              documentId: doc.id,
              tenantId: String(doc.metadata.tenant_id ?? ''),
              content: doc.document,
              concepts: doc.metadata.concepts,
            });
            replaceDocumentPointers(sqlite, {
              documentId: doc.id,
              tenantId: String(doc.metadata.tenant_id ?? ''),
              content: doc.document,
              concepts: doc.metadata.concepts,
            });
          }
        }
        writeVectorIndexManifest(indexDb, plan, applied.failedIds);
        if (applied.errors > 0) throw new Error(applied.firstError ?? `${applied.errors} vector batch(es) failed`);

        if (!getAbortFlag(tenantId)) {
          setIndexingStatus(indexDb, config, false, rows.length, rows.length, undefined, tenantId);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setIndexingStatus(indexDb, config, false, 0, 0, msg, tenantId);
      } finally {
        await store.close().catch(() => undefined);
        await entityStore.close().catch(() => undefined);
      }
    });
    (deps.runInBackground ?? ((backgroundTask) => { void backgroundTask; }))(task);

    return { jobId, status: 'started', model: key, batchSize: batch, tenantId };
  }, {
    body: t.Object({
      model: t.Optional(t.String()),
      sourcePath: t.Optional(t.String()),
      batchSize: t.Optional(t.Number()),
    }),
    detail: {
      tags: ['indexer'],
      summary: 'Start vector indexing job',
    },
  });
});
