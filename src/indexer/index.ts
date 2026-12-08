/**
 * Oracle v2 Indexer
 *
 * Parses markdown files from psi/memory and creates:
 * 1. SQLite index (source of truth for metadata)
 * 2. FTS5 full-text index
 *
 * Vector indexing (LanceDB) is handled separately by src/scripts/index-model.ts
 * to keep a single source of truth for the canonical LanceDB path + collection
 * (via the EMBEDDING_MODELS registry used by the server).
 */

import fs from 'fs';
import path from 'path';
import { Database } from 'bun:sqlite';
import { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { and, eq, or, isNull, inArray, type SQL } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { oracleDocuments } from '../db/schema.ts';
import { createDatabase } from '../db/index.ts';
import { currentTenantId } from '../middleware/tenant.ts';
import { detectProject } from '../server/project-detect.ts';
import type { OracleDocument, IndexerConfig } from '../types.ts';

import { setIndexingStatus } from './status.ts';
import { backupDatabase } from './backup.ts';
import { parseResonanceFile, parseLearningFile, parseRetroFile, parseDistillationFile } from './parser.ts';
import { getEmbeddingModels } from '../vector/factory.ts';
import { collectDocuments, collectPsiLearn, collectSecurityCorpus } from './collectors.ts';
import { collectPsiInbox } from './collect-inbox.ts';
import { collectVaultExtraDocuments } from './collect-vault-extras.ts';
import {
  changedDocumentIds,
  enqueueVectorReindexJobs,
  snapshotActiveIndexerDocs,
  supersedeReplacedSourceDocs,
} from './reindex-state.ts';
import { yieldToEventLoop } from './storage.ts';
import { FTS_DELETE_BY_ID } from '../search/fts-lookup.ts';
import { storeDocuments } from './storage.ts';
import { chunkDocumentsForIndexing, DEFAULT_CHUNK_CHARS } from './chunker.ts';
import { primeThaiSegments } from '../nlp/thai-chunks.ts';
import { removeDocumentPointers } from '../search/pointer-index.ts';
import { loadOverrides } from '../tiers/store.ts';

export interface IndexOptions {
  append?: boolean;
}

export class OracleIndexer {
  private sqlite: Database;
  private db: BunSQLiteDatabase<typeof schema>;
  private config: IndexerConfig;
  private project: string | null;
  private seenContentHashes: Set<string> = new Set();

  constructor(config: IndexerConfig) {
    this.config = config;
    const { sqlite, db } = createDatabase(config.dbPath);
    this.sqlite = sqlite;
    this.db = db;
    this.project = detectProject(config.repoRoot);
    console.log(`[Indexer] Detected project: ${this.project || '(universal)'}`);
  }

  /**
   * Main indexing workflow
   */
  async index(options: IndexOptions = {}): Promise<void> {
    const append = options.append === true;
    const tenantId = currentTenantId();
    const indexerOwnedWhere = tenantScopedWhere(
      or(eq(oracleDocuments.createdBy, 'indexer'), isNull(oracleDocuments.createdBy))!,
      tenantId,
    );
    console.log(append ? 'Starting Oracle indexing in append mode...' : 'Starting Oracle indexing...');
    this.seenContentHashes.clear();

    setIndexingStatus(this.db, this.config, true, 0, 100);
    backupDatabase(this.sqlite, this.config);

    // Safety: verify the source directory layout exists. If ψ/memory/ is
    // completely missing, abort before smart-delete to prevent wiping the DB
    // when the indexer is launched from the wrong working directory.
    const psiMemoryDir = path.join(this.config.repoRoot, '\u03c8', 'memory');
    const existingIndexerDocCount = this.db.select({ id: oracleDocuments.id })
      .from(oracleDocuments)
      .where(indexerOwnedWhere)
      .all().length;

    if (!append && !fs.existsSync(psiMemoryDir) && existingIndexerDocCount > 0) {
      throw new Error(
        `Refusing to index: ${psiMemoryDir} does not exist but DB has ${existingIndexerDocCount} indexer docs. ` +
        `Set ORACLE_REPO_ROOT or run from a directory containing ψ/memory/ to avoid data loss.`
      );
    }

    const beforeDocs = snapshotActiveIndexerDocs(this.db, tenantId);

    // Collect documents from all source types
    const shared = { config: this.config, seenContentHashes: this.seenContentHashes };
    const documents: OracleDocument[] = [
      ...collectDocuments({ ...shared, subdir: 'resonance', parseFn: parseResonanceFile, label: 'resonance' }),
      ...collectDocuments({ ...shared, subdir: 'learnings', parseFn: parseLearningFile, label: 'learning' }),
      ...collectDocuments({ ...shared, subdir: 'retrospectives', parseFn: parseRetroFile, label: 'retrospective' }),
      ...collectDocuments({ ...shared, subdir: 'distillations', parseFn: parseDistillationFile, label: 'distillation' }),
      ...collectPsiLearn(shared),
      ...collectPsiInbox(shared),
      // Last of the markdown collectors on purpose: it is the catch-all for ψ/outbox and the
      // non-memory crew trees, so every more specific parser gets first claim on a content
      // hash before this one sees it.
      ...collectVaultExtraDocuments(shared),
      ...collectSecurityCorpus(shared),
    ];

    // Safety: if we found zero source documents but the DB has existing
    // indexer-created content, abort rather than smart-deleting everything.
    if (!append && documents.length === 0 && existingIndexerDocCount > 0) {
      throw new Error(
        `Refusing to index: found 0 source documents but DB has ${existingIndexerDocCount} indexer docs. ` +
        `Check that ψ/memory/ contains .md files and ORACLE_REPO_ROOT points to the correct location.`
      );
    }

    // Ids come from the relative path (resonance_ψ/memory/resonance/oracle_0...), and every vault has the
    // same paths. With a global primary key, a tenant import overwrote other tenants' rows (2026-11-25:
    // default lost 420 rows to pulse/nexus). Non-default tenants get their own id namespace.
    if (tenantId && tenantId !== 'default') {
      for (const d of documents) if (!d.id.startsWith(`${tenantId}:`)) d.id = `${tenantId}:${d.id}`;
    }
    await primeThaiSegments(this.sqlite, documents.map((d) => d.content), DEFAULT_CHUNK_CHARS);
    const indexDocuments = chunkDocumentsForIndexing(documents);
    if (indexDocuments.length !== documents.length) {
      console.log(`Chunked ${documents.length} source documents into ${indexDocuments.length} index chunks`);
    }

    if (append) {
      console.log('Append mode: skipping smart delete (preserving existing docs from other repo roots)');
    } else {
      // Smart deletion: remove indexer-created docs whose source file no longer exists.
      //
      // Deletion MUST be scoped to what this run actually produced. Writes are
      // project-scoped (storage.ts tags every row with doc.project || project), so an
      // unscoped delete pulls in every OTHER project's rows and marks them stale purely
      // because their sourceFile does not resolve under *this* repoRoot — silently
      // destroying a shared oracle.db from an unrelated repo. See arra-oracle-v3#2996.
      //
      // Scoping by `project === this.project` alone would be wrong: a run legitimately
      // emits docs for OTHER projects (e.g. ψ/learn/<org>/<repo>/ is tagged with that
      // nested repo). So the owned set is "every project this run just produced", which
      // both covers nested projects and excludes projects this repoRoot never writes.
      const runProjects = new Set(
        indexDocuments.map(doc => (doc.project ?? this.project)?.toLowerCase() ?? null),
      );

      const allIndexerDocs = this.db.select({
        id: oracleDocuments.id,
        sourceFile: oracleDocuments.sourceFile,
        project: oracleDocuments.project,
      })
        .from(oracleDocuments)
        .where(indexerOwnedWhere)
        .all()
        // Trade-off: rows for a project this run no longer emits are never reclaimed
        // (they leak as staleness). That is deliberate — leaking a stale row is
        // recoverable, deleting another repo's index is not.
        .filter(d => runProjects.has(d.project ?? null));

      const idsToDelete = allIndexerDocs
        .filter(d => !fs.existsSync(path.join(this.config.repoRoot, d.sourceFile)))
        .map(d => d.id);

      // Safety: if smart-delete would drop more than half of existing indexer
      // docs, we're almost certainly running from the wrong repoRoot — the docs
      // on disk at this repoRoot just don't match what's in the DB. Abort rather
      // than wiping historical data. Set ORACLE_FORCE_REINDEX=1 to override.
      const forceFlag = process.env.ORACLE_FORCE_REINDEX === '1';
      if (
        !forceFlag &&
        allIndexerDocs.length > 0 &&
        idsToDelete.length / allIndexerDocs.length > 0.5
      ) {
        throw new Error(
          `Refusing to delete ${idsToDelete.length}/${allIndexerDocs.length} docs (>50%). ` +
          `repoRoot="${this.config.repoRoot}" likely doesn't match the source files this DB was built from. ` +
          `Set ORACLE_REPO_ROOT to the correct path, or ORACLE_FORCE_REINDEX=1 to override.`
        );
      }

      console.log(`Smart delete: ${idsToDelete.length} stale docs (preserving oracle_learn)`);

      if (idsToDelete.length > 0) {
        this.db.delete(oracleDocuments).where(inArray(oracleDocuments.id, idsToDelete)).run();
        const BATCH_SIZE = 500;
        const deleteFts = this.sqlite.prepare(FTS_DELETE_BY_ID);
        for (let i = 0; i < idsToDelete.length; i += BATCH_SIZE) {
          const batch = idsToDelete.slice(i, i + BATCH_SIZE);
          for (const id of batch) deleteFts.run(id); // by rowid: oracle_fts.id is UNINDEXED
          removeDocumentPointers(this.sqlite, tenantId, batch);
        }
      }
    }

    const changedIds = changedDocumentIds(beforeDocs, indexDocuments);

    // Store in SQLite + FTS5 first. Vector work is queued afterwards so
    // embedding failures cannot roll back the source-of-truth text index.
    await storeDocuments(this.sqlite, this.db, null, this.project, indexDocuments, { tenantId, tierOverrides: loadOverrides(this.config.repoRoot) });
    const superseded = supersedeReplacedSourceDocs(this.db, indexDocuments, tenantId);
    // In slices with a yield between them: one pass over every chunk blocked the loop for tens of seconds (#3039).
    const vectorJobs = { queued: 0, skipped: 0, failed: 0 };
    for (let i = 0; i < indexDocuments.length; i += 200) {
      const r = safeEnqueueVectorJobs(this.db, indexDocuments.slice(i, i + 200), changedIds);
      vectorJobs.queued += r.queued; vectorJobs.skipped += r.skipped; vectorJobs.failed += r.failed;
      await yieldToEventLoop();
    }

    setIndexingStatus(this.db, this.config, false, indexDocuments.length, indexDocuments.length);
    console.log(`Indexed ${indexDocuments.length} chunks (SQLite + FTS5)`);
    if (superseded > 0) console.log(`Superseded ${superseded} stale document ids from reindexed sources`);
    console.log(`Queued ${vectorJobs.queued} vector job(s); skipped ${vectorJobs.skipped}`);
    if (vectorJobs.failed > 0) console.warn(`Failed to queue ${vectorJobs.failed} vector job(s); FTS5 index remains current`);
    console.log('Indexing complete!');
  }

  /** Close database connections */
  async close(): Promise<void> {
    this.sqlite.close();
  }
}

function tenantScopedWhere(base: SQL, tenantId: string | undefined): SQL {
  return tenantId ? and(base, eq(oracleDocuments.tenantId, tenantId))! : base;
}

function safeEnqueueVectorJobs(db: BunSQLiteDatabase<typeof schema>, documents: OracleDocument[], changedIds: Set<string>) {
  try {
    return enqueueVectorReindexJobs(db, documents, getEmbeddingModels(), changedIds);
  } catch {
    return { queued: 0, skipped: 0, failed: documents.length };
  }
}
