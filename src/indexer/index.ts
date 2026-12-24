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
import { and, count, eq, or, isNull, type SQL } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { oracleDocuments } from '../db/schema.ts';
import { createDatabase } from '../db/index.ts';
import { tenantIdForWrite } from '../middleware/tenant.ts';
import { detectProject } from '../server/project-detect.ts';
import type { OracleDocument, IndexerConfig } from '../types.ts';

import { setIndexingStatus } from './status.ts';
import { backupDatabase } from './backup.ts';
import { getEmbeddingModels } from '../vector/factory.ts';
import { leaveOutOthers } from './leave-out.ts';
import { documentsOfRun } from './collect-all.ts';
import { noteMadeHere } from './read-here.ts';
import { smartDeleteStaleDocs } from './smart-delete.ts';
import { supersedeReplacedSourceDocs } from './reindex-state.ts';
import { markRekeyedRetros } from './retro-rekey.ts';
import { changedDocumentIds } from './changed-docs.ts';
import { planRun, stampHashes } from './skip-unchanged.ts';
import { startVectorQueue } from './vector-queue.ts';
import { withoutMarkedCopies } from './duplicate-marks.ts';
import { yieldToEventLoop } from './storage.ts';
import { storeDocuments } from './storage.ts';
import { chunkDocumentsForIndexing, DEFAULT_CHUNK_CHARS } from './chunker.ts';
import { primeThaiSegments } from '../nlp/thai-chunks.ts';
import { loadOverrides } from '../tiers/store.ts';
import { documentTierResolver, sqliteSettingReader } from '../tiers/for-docs.ts';
import { closedAmong, refreshAfterRun } from '@/indexer/closed-notes.ts';
import { removedVectors } from '@/indexer/vectors-to-remove.ts';
import { endOfRun, othersHaveNotes } from './left-for.ts';
import type { Said } from './other-space-notes.ts';
import { pointToSuccessors } from './replaced-notes.ts';

export interface IndexOptions {
  append?: boolean;
  /** false: skip the database backup this run (a batch, e.g. a vault ingest, backs up once at its start). */
  backup?: boolean;
  /** The answer goes to the owner of the server: it may name spaces and files. */
  names?: boolean;
  /** Started in a shell (cli.ts), which may not say where the notes are. */
  byHand?: boolean;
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

  /** Main indexing workflow. Answers what it says at its end about files it left to others (left-for.ts), in numbers unless `names` is set. */
  async index(options: IndexOptions = {}): Promise<string[]> {
    const append = options.append === true;
    // No tenant (bun run index, a no-header POST /api/indexer/reindex) = the default tenant, the one the rows are written
    // to (storage.ts). Undefined here once meant "every tenant" to smart delete and the supersede step (#3328).
    const tenantId = tenantIdForWrite();
    const indexerOwnedWhere = tenantScopedWhere(
      or(eq(oracleDocuments.createdBy, 'indexer'), isNull(oracleDocuments.createdBy))!,
      tenantId,
    );
    console.log(append ? 'Starting Oracle indexing in append mode...' : 'Starting Oracle indexing...');
    this.seenContentHashes.clear();
    const runStart = Date.now(); // a time at or after it on a chunk is a parse-time stamp, not the file's (index-hash.ts)

    setIndexingStatus(this.db, this.config, true, 0, 100, undefined, tenantId);
    if (options.backup !== false) backupDatabase(this.sqlite, this.config);

    // Safety: verify the source directory layout exists. If ψ/memory/ is
    // completely missing, abort before smart-delete to prevent wiping the DB
    // when the indexer is launched from the wrong working directory.
    const psiMemoryDir = path.join(this.config.repoRoot, '\u03c8', 'memory');
    const existingIndexerDocCount = this.db.select({ n: count() })
      .from(oracleDocuments)
      .where(indexerOwnedWhere)
      .get()?.n ?? 0;

    if (!append && !fs.existsSync(psiMemoryDir) && existingIndexerDocCount > 0) {
      throw new Error(
        `Refusing to index: ${psiMemoryDir} does not exist but DB has ${existingIndexerDocCount} indexer docs. ` +
        `Set ORACLE_REPO_ROOT or run from a directory containing ψ/memory/ to avoid data loss.`
      );
    }

    // Collect documents from all source types
    const documents: OracleDocument[] = documentsOfRun(this.sqlite, this.config, tenantId, this.seenContentHashes);

    // Safety: if we found zero source documents but the DB has existing
    // indexer-created content, abort rather than smart-deleting everything.
    if (!append && documents.length === 0 && existingIndexerDocCount > 0) {
      throw new Error(
        `Refusing to index: found 0 source documents but DB has ${existingIndexerDocCount} indexer docs. ` +
        `Check that ψ/memory/ contains .md files and ORACLE_REPO_ROOT points to the correct location.`
      );
    }

    // Also on a new database: a run that says "complete" there passes for a rebuild, and the time it writes down (private-since.ts) is not the one beside the notes.
    if (options.byHand && documents.length === 0 && !othersHaveNotes(this.config.repoRoot, tenantId)) {
      const why = `Refusing to index: no note was found below ${path.join(path.resolve(this.config.repoRoot), 'ψ')}. Set ORACLE_REPO_ROOT to the folder that holds the ψ of the notes.`;
      setIndexingStatus(this.db, this.config, false, 0, 0, why, tenantId);
      throw new Error(why);
    }

    await primeThaiSegments(this.sqlite, documents.map((d) => d.content), DEFAULT_CHUNK_CHARS);
    const indexDocuments = chunkDocumentsForIndexing(documents);
    if (indexDocuments.length !== documents.length) {
      console.log(`Chunked ${documents.length} source documents into ${indexDocuments.length} index chunks`);
    }

    // Which chunks already are what the file says (index_hash): those are not written, queued or stamped again.
    const tierOverrides = loadOverrides(this.config.repoRoot);
    const tierOf = documentTierResolver(sqliteSettingReader(this.sqlite), tierOverrides);
    const said = new Map<string, Said>();
    const shut = closedAmong(this.sqlite, indexDocuments.map((doc) => doc.id)); // before anything here makes a new list
    const ownDocuments = leaveOutOthers(this.sqlite, this.db, indexDocuments, tenantId, this.config.repoRoot, said);
    const plan = await planRun(this.sqlite, ownDocuments, { project: this.project, tenantId, runStart, tierOf });
    // Before smart delete and before storeDocuments overwrite anything: the stored text of the chunks to write, by id.
    const changedIds = await changedDocumentIds(this.sqlite, plan.write);

    if (append) {
      console.log('Append mode: skipping smart delete (preserving existing docs from other repo roots)');
    } else {
      smartDeleteStaleDocs({ db: this.db, sqlite: this.sqlite, config: this.config, project: this.project, tenantId, indexerOwnedWhere, indexDocuments });
    }

    // Store in SQLite + FTS5 first. Vector work is queued afterwards so
    // embedding failures cannot roll back the source-of-truth text index.
    const refused = await storeDocuments(this.sqlite, this.db, null, this.project, plan.write, { tenantId, tierOverrides, hashed: true, root: this.config.repoRoot });
    // A document the takeover guard refused was not written: it must not queue jobs. An unchanged one is still current: it keeps its source's other chunks from being superseded.
    const writtenDocuments = refused.size ? plan.write.filter((d) => !refused.has(d.id)) : plan.write;
    const currentDocuments = refused.size ? ownDocuments.filter((d) => !refused.has(d.id)) : ownDocuments;
    noteMadeHere(this.sqlite, { space: tenantId, root: this.config.repoRoot, own: this.project }, currentDocuments, !append && !this.config.onlyProjects && !this.config.onlyFiles);
    const lost = pointToSuccessors(this.sqlite, tenantId, ownDocuments);
    // First the precise step: an old-shape retro row of the same file is replaced chunk to chunk and tagged (retro-rekey.ts).
    // Run after it, the generic step below finds those rows already marked and leaves them alone.
    const rekeyed = await markRekeyedRetros(this.sqlite, currentDocuments, tenantId, yieldToEventLoop);
    const superseded = supersedeReplacedSourceDocs(this.db, currentDocuments, tenantId);
    // In slices with a yield between them: one pass over every chunk blocked the loop for tens of seconds (#3039).
    const vectorJobs = { queued: 0, skipped: 0, failed: 0 };
    let markedCopies = 0; // chunks marked as copies of another vault's note: the first copy carries the vector
    const queue = startVectorQueue(this.db, getEmbeddingModels); // models and the table are read once per run
    const clean: string[] = []; // written rows whose pointers and jobs are committed: stamped last (skip-unchanged.ts)
    for (let i = 0; i < writtenDocuments.length; i += 200) {
      const written = writtenDocuments.slice(i, i + 200);
      const slice = withoutMarkedCopies(this.sqlite, written);
      markedCopies += slice.marked;
      const r = queue.enqueue(slice.kept, changedIds);
      vectorJobs.queued += r.queued; vectorJobs.skipped += r.skipped; vectorJobs.failed += r.failed;
      if (r.failed === 0) for (const d of written) clean.push(d.id); // a slice whose jobs failed stays '' and is written again next run
      await yieldToEventLoop();
    }
    await stampHashes(this.sqlite, plan.hashes, clean);
    const ids = ownDocuments.map((doc) => doc.id); // a run that took out and stored nothing leaves the list right, unless a row of its own is on it: the note that closed that one may be gone
    if (!append || writtenDocuments.length + rekeyed + superseded > 0 || closedAmong(this.sqlite, ids).size > 0) refreshAfterRun(this.sqlite, ids);
    // A closed row got no job above, nor in the run that stored it. What is open again is written down (vectors-to-remove.ts), and its vector, if it has one, may be of other words.
    const removed = removedVectors(this.sqlite), opened = removed ? ownDocuments.filter((doc) => removed.now(doc.id) === 'open') : [];
    for (let i = 0; i < opened.length; i += 200) {
      const r = queue.enqueue(withoutMarkedCopies(this.sqlite, opened.slice(i, i + 200)).kept, new Set([...changedIds, ...shut]));
      vectorJobs.queued += r.queued; vectorJobs.failed += r.failed;
      await yieldToEventLoop();
    }

    setIndexingStatus(this.db, this.config, false, indexDocuments.length, indexDocuments.length, undefined, tenantId);
    console.log(`Indexed ${ownDocuments.length} chunks (SQLite + FTS5): ${writtenDocuments.length} written, ${plan.unchanged} unchanged, ${plan.adopted} adopted (hash stamped only), ${plan.tierUpdated} tier-only updates`);
    if (rekeyed > 0) console.log(`Re-keyed ${rekeyed} old-shape retro row(s): superseded by the row that carries the path`);
    if (superseded > 0) console.log(`Superseded ${superseded} stale document ids from reindexed sources`);
    console.log(`Queued ${vectorJobs.queued} vector job(s); skipped ${vectorJobs.skipped}`);
    if (markedCopies > 0) console.log(`Marked ${markedCopies} chunk(s) as copies of a note in another vault (no vector job, search shows the first copy)`);
    if (vectorJobs.failed > 0) console.warn(`Failed to queue ${vectorJobs.failed} vector job(s); FTS5 index remains current`);
    console.log('Indexing complete!');
    // A run a space started for its own projects is not the owner's (own-projects.ts).
    const end = { root: this.config.repoRoot, space: tenantId, said, lost, docs: ownDocuments }, whole = !this.config.onlyProjects && !this.config.onlyFiles;
    for (const line of endOfRun(this.sqlite, { ...end, owner: whole })) console.log(line);
    return endOfRun(this.sqlite, { ...end, owner: options.names === true });
  }

  /** Close database connections */
  async close(): Promise<void> {
    this.sqlite.close();
  }
}

function tenantScopedWhere(base: SQL, tenantId: string): SQL {
  return and(base, eq(oracleDocuments.tenantId, tenantId))!;
}
