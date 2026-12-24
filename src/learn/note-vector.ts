/**
 * The vector of a note that was just told, written at once. A person asks about what they said a minute ago, and beside notes that
 * have a vector one without it comes last or not at all: `arra learn` wrote none, and such a note was first for 0 of 6 questions
 * (6 of 6 when it was told over MCP). Both ways of telling use this: the oracle_learn tool and POST /api/learn. So does PUT
 * /api/learn/:id: after a correction, search by meaning still gave the old words.
 *
 *  - Default: embedded here and now. When no embedder answers, the note is still found by its words.
 *  - The answer waits 3 s for it. The note is stored by then, so a slow embedder must not make it look lost; the write goes on.
 *  - It is the vector an index run would write, and it goes on that run's list: the next run does not embed the note again, and
 *    takes the vector away when the note is gone.
 *  - ORACLE_INDEXER_ENQUEUE=1: a row in indexing_jobs, for the daemon that embeds later. Never blocks the caller.
 *  - A private space is keyword-only: the shared vector store has no wall between spaces (#3383).
 */
import type { Database } from 'bun:sqlite';
import { privateTenantWrite } from '@/indexer/private-docs.ts';
import { filterVectorDocs } from '@/indexer/vector-doc-filter.ts';
import { planVectorIndex, writeVectorIndexManifest } from '@/indexer/vector-index-manifest.ts';
import { selectVectorRows, vectorDoc } from '@/scripts/index-model-rows.ts';
import { errorDetails, errorForLog } from '@/tools/learn-errors.ts';
import { withYieldingTimeout } from '@/util/yielding-timeout.ts';
import { isVectorSectionEnabled } from '@/vector/config.ts';
import { ensureVectorStoreConnected, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { getVectorRuntimeStatus } from '@/vector/runtime-status.ts';

export interface NoteVector {
  /** `pending`: the embedder is slow, and the vector is written behind the answer. */
  embedding: 'ok' | 'skipped' | 'failed' | 'enqueued' | 'pending';
  embeddingError?: ReturnType<typeof errorDetails>;
}
type Enqueue = (sqlite: Database, job: { docId: string; models: ReturnType<typeof getEmbeddingModels> }) => void;

const ANSWER_WITHIN_MS = 3000; // `arra learn` gives up after 5 s, a request after 30 s

// Loaded on first use: a static import would tie every reader of the tools' definitions to the job queue. Without it learn still works.
let enqueueJob: Promise<Enqueue | null> | undefined;
const loadEnqueue = () => enqueueJob ??= import('@/indexer/jobs.ts').then((jobs) => jobs.enqueueIndexJob as Enqueue, () => null);

const modelOfNotes = () => process.env.ORACLE_EMBEDDING_MODEL || primaryModelKey(getEmbeddingModels());
/** What an index run would embed of this note. Nothing when the note is gone, or is too short for a vector. */
const documentOf = (sqlite: Database, id: string) => filterVectorDocs(selectVectorRows(sqlite, id).map(vectorDoc)).kept[0];

/** Out of every collection: an index run fills the one it is asked for, and the daemon behind ORACLE_INDEXER_ENQUEUE all of them. */
async function dropEverywhere(id: string): Promise<void> {
  const drop = async (model: string) => (await ensureVectorStoreConnected(model)).deleteDocuments?.([id]);
  for (const done of await Promise.allSettled(Object.keys(getEmbeddingModels()).map(drop))) if (done.status === 'rejected') throw done.reason;
}

async function embedNow(sqlite: Database, id: string, changed: boolean): Promise<NoteVector> {
  try {
    const doc = documentOf(sqlite, id);
    if (!doc && !changed) return { embedding: 'skipped' };
    if (changed) await dropEverywhere(id); // first: without an embedder the note has no vector, not the one of its old words
    if (!doc) return { embedding: 'skipped' };
    const model = modelOfNotes(), store = await ensureVectorStoreConnected(model); // awaited: before its connect() is through, a write fails (#2931)
    await store.addDocuments([doc]);
    if (!documentOf(sqlite, id)) { // deleted while the embedder was asked
      await store.deleteDocuments?.([id]);
      return { embedding: 'skipped' };
    }
    // Before the first index run there is no list, and that run writes every vector anew.
    if (sqlite.query('SELECT 1 FROM vector_index_manifest WHERE model_key = ? LIMIT 1').get(model)) writeVectorIndexManifest(sqlite, planVectorIndex([doc], new Map(), model));
    return { embedding: 'ok' };
  } catch (err) {
    console.warn(`[oracle_learn] vector embedding failed: ${errorForLog(err)}`);
    console.warn(`[oracle_learn] document still searchable via FTS5; run 'bun src/scripts/index-model.ts <model>' later to backfill vectors`);
    return { embedding: 'failed', embeddingError: errorDetails(err) };
  }
}

/** `id`: a note that is stored, its words in the search index too. `changed`: it had other words before. */
export async function writeNoteVector(sqlite: Database, id: string, { changed = false } = {}): Promise<NoteVector> {
  const enqueue = process.env.ORACLE_INDEXER_ENQUEUE === '1' ? await loadEnqueue() : null;
  if (privateTenantWrite()) return { embedding: 'skipped' };
  if (enqueue) {
    try {
      enqueue(sqlite, { docId: id, models: getEmbeddingModels() });
      return { embedding: 'enqueued' };
    } catch (err) {
      console.warn(`[oracle_learn] enqueue failed: ${errorForLog(err)}`);
      return { embedding: 'failed', embeddingError: errorDetails(err) };
    }
  }
  return withYieldingTimeout(embedNow(sqlite, id, changed), ANSWER_WITHIN_MS).catch((): NoteVector => ({ embedding: 'pending' }));
}

/** Is search by meaning on, as handleSearch asks? With every collection switched off the config throws: that is off too. */
function searchedByMeaning(): boolean {
  try { return isVectorSectionEnabled() && getVectorRuntimeStatus().vectorMode !== 'disabled'; } catch { return false; }
}

/** For the learn routes: where search by meaning is off, no store is opened, no embedder is asked, and nothing is waited for. */
export async function writeNoteVectorIfSearched(sqlite: Database, id: string, options?: { changed?: boolean }): Promise<NoteVector> {
  return searchedByMeaning() || process.env.ORACLE_INDEXER_ENQUEUE === '1' ? writeNoteVector(sqlite, id, options) : { embedding: 'skipped' };
}

/** A deleted note is not found by its meaning either, and not only after the next index run. */
export async function dropNoteVector(id: string): Promise<void> {
  if (!searchedByMeaning()) return;
  try { await withYieldingTimeout(dropEverywhere(id), ANSWER_WITHIN_MS); } catch (err) { console.warn(`[learn] the vector of a deleted note stays until the next index run: ${errorForLog(err)}`); }
}
