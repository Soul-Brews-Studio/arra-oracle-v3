/**
 * The vector of a note that was just told, written at once. A person asks about what they said a minute ago, and beside notes that
 * have a vector one without it comes last or not at all: `arra learn` wrote none, and such a note was first for 0 of 6 questions
 * (6 of 6 when it was told over MCP). Both ways of telling use this: the oracle_learn tool and POST /api/learn.
 *
 *  - Default: embedded here and now. When no embedder answers, the note is still found by its words.
 *  - ORACLE_INDEXER_ENQUEUE=1: a row in indexing_jobs, for the daemon that embeds later. Never blocks the caller.
 *  - A private space is keyword-only: the shared vector store has no wall between spaces (#3383).
 */
import type { Database } from 'bun:sqlite';
import { privateTenantWrite } from '@/indexer/private-docs.ts';
import { tenantIdForWrite } from '@/middleware/tenant.ts';
import { errorDetails, errorForLog } from '@/tools/learn-errors.ts';
import { isVectorSectionEnabled } from '@/vector/config.ts';
import { ensureVectorStoreConnected, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { getVectorRuntimeStatus } from '@/vector/runtime-status.ts';

export interface ToldNote {
  id: string;
  /** What the search index holds of it: the body, without the head of the file. */
  text: string;
  type: string;
  sourceFile: string;
  project?: string | null;
  concepts: string[];
}
export interface NoteVector {
  embedding: 'ok' | 'skipped' | 'failed' | 'enqueued';
  embeddingError?: ReturnType<typeof errorDetails>;
}
type Enqueue = (sqlite: Database, job: { docId: string; models: ReturnType<typeof getEmbeddingModels> }) => void;

// Loaded on first use: a static import would tie every reader of the tools' definitions to the job queue. Without it learn still works.
let enqueueJob: Promise<Enqueue | null> | undefined;
const loadEnqueue = () => enqueueJob ??= import('@/indexer/jobs.ts').then((jobs) => jobs.enqueueIndexJob as Enqueue, () => null);

export async function writeNoteVector(sqlite: Database, note: ToldNote): Promise<NoteVector> {
  const enqueue = process.env.ORACLE_INDEXER_ENQUEUE === '1' ? await loadEnqueue() : null;
  if (privateTenantWrite()) return { embedding: 'skipped' };
  if (enqueue) {
    try {
      enqueue(sqlite, { docId: note.id, models: getEmbeddingModels() });
      return { embedding: 'enqueued' };
    } catch (err) {
      console.warn(`[oracle_learn] enqueue failed: ${errorForLog(err)}`);
      return { embedding: 'failed', embeddingError: errorDetails(err) };
    }
  }
  try {
    const model = process.env.ORACLE_EMBEDDING_MODEL || primaryModelKey(getEmbeddingModels());
    const store = await ensureVectorStoreConnected(model); // awaited: before its connect() is through, a write fails (#2931)
    await store.addDocuments([{
      id: note.id,
      document: note.text,
      metadata: { type: note.type, source_file: note.sourceFile, project: note.project || '', concepts: note.concepts.join(','), tenant_id: tenantIdForWrite() },
    }]);
    return { embedding: 'ok' };
  } catch (err) {
    console.warn(`[oracle_learn] vector embedding failed: ${errorForLog(err)}`);
    console.warn(`[oracle_learn] document still searchable via FTS5; run 'bun src/scripts/index-model.ts <model>' later to backfill vectors`);
    return { embedding: 'failed', embeddingError: errorDetails(err) };
  }
}

/** For POST /api/learn: where search by meaning is off, no store is opened, no embedder is asked, and nothing is waited for. */
export async function writeNoteVectorIfSearched(sqlite: Database, note: ToldNote): Promise<NoteVector> {
  const searched = isVectorSectionEnabled() && getVectorRuntimeStatus().vectorMode !== 'disabled'; // as handleSearch asks
  return searched || process.env.ORACLE_INDEXER_ENQUEUE === '1' ? writeNoteVector(sqlite, note) : { embedding: 'skipped' };
}
