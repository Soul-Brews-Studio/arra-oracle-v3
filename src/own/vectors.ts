/**
 * The notes that have no vector yet get one, in small portions, each written down when it is done: whatever stops this in between, it goes on from
 * there. Which pieces of a note are worth a vector is decided as in every other run over the whole index (indexer/vector-doc-filter.ts). A piece that
 * gets none is written down too, as looked at, or it would wait for ever and be in the way of the others.
 */
import { sqlite } from '@/db/index.ts';
import { openRows } from '@/indexer/closed-notes.ts';
import { filterVectorDocs } from '@/indexer/vector-doc-filter.ts';
import { embedAhead, sortByLength } from '@/indexer/vector-embed-ahead.ts';
import { planVectorIndex, writeVectorIndexManifest } from '@/indexer/vector-index-manifest.ts';
import { notPrivateSql } from '@/middleware/private-spaces.ts';
import { FTS_BY_ID } from '@/search/fts-lookup.ts';
import { loadVectorConfig } from '@/vector/config.ts';
import { createEmbedderForModel, ensureVectorStoreConnected, getEmbeddingModels } from '@/vector/factory.ts';
import type { VectorDocument, VectorStoreAdapter } from '@/vector/types.ts';
import { quietly } from './app.ts';
import { askWith } from './ask-embedder.ts';
import { keepVectors, markVectors, type Kept } from './keep-vectors.ts';
import { embedderAnswers, keyOf, oweVectors } from './meaning.ts';

export interface Written {
  /** Pieces of notes. */
  written: number;
  /** The embedder does not answer. */
  failed: boolean;
  /** Notes that still have none. */
  waiting: number;
}

/** In the list of vectors (vector_index_manifest) these stand instead of a hash: not worth a vector, and one that the embedder answers with an error. */
type Without = 'no vector' | 'refused';
const LISTED = "SELECT 1 FROM vector_index_manifest m WHERE m.id = ?1 || ':' ||";
/** The pieces that are not in the list yet, without what nobody may find. */
const unlisted = () => {
  const { clause, params } = notPrivateSql('n');
  return { sql: `FROM oracle_documents n WHERE NOT EXISTS (${LISTED} n.id) ${clause}${openRows(sqlite, 'n')}`, params };
};
/** How many notes have a piece that nobody looked at yet. */
export function waitingNow(): number {
  const key = keyOf(loadVectorConfig()), { sql, params } = unlisted();
  return key ? (sqlite.query(`SELECT count(DISTINCT n.source_file) AS n ${sql}`).get(key, ...params) as { n: number }).n : 0;
}

type Row = Record<'id' | 'tenant_id' | 'type' | 'source_file' | 'concepts' | 'content', string> & { project: string | null; listed: number };
/**
 * The pieces of not more than `most` notes, newest note first: those that get a vector, and those that are not worth one. A short piece is worth one
 * only when it is all of its file, so the other pieces of a file are asked for too.
 */
function owed(key: string, most = -1): { docs: VectorDocument[]; none: VectorDocument[] } {
  const { sql, params } = unlisted();
  const rows = sqlite.query(`SELECT d.id, d.tenant_id, d.type, d.source_file, d.concepts, d.project, GROUP_CONCAT(f.content, '\n') AS content,
      EXISTS (${LISTED} d.id) AS listed
    FROM oracle_documents d JOIN ${FTS_BY_ID} f ON f.id = d.id
    WHERE d.source_file IN (SELECT n.source_file ${sql} GROUP BY n.source_file ORDER BY max(n.created_at) DESC LIMIT ${most})
    GROUP BY d.id ORDER BY d.created_at DESC`).all(key, ...params) as Row[];
  const listed = new Set(rows.filter((row) => row.listed).map((row) => row.id));
  const all = rows.map(({ id, content, project, listed: _, ...known }) => ({ id, document: content, metadata: { ...known, ...(project && { project }) } }));
  const { kept } = filterVectorDocs(all), worth = new Set(kept);
  return { docs: kept.filter((doc) => !listed.has(doc.id)), none: all.filter((doc) => !worth.has(doc) && !listed.has(doc.id)) };
}

/** Notes with a piece that the embedder in use answers with an error: it is found by its words only. */
export function refusedNow(): number {
  const key = keyOf(loadVectorConfig()), sql = "FROM vector_index_manifest WHERE model_key = ? AND content_hash = 'refused'";
  return key ? (sqlite.query(`SELECT count(DISTINCT source_file) AS n ${sql}`).get(key) as { n: number }).n : 0;
}

/** Writes the pieces into the list: they have their vector, or get none. */
function enter(key: string, docs: VectorDocument[], without?: Without): void {
  const plan = planVectorIndex(docs, new Map(), key, { pruneStale: false });
  writeVectorIndexManifest(sqlite, without ? { ...plan, entries: plan.entries.map((entry) => ({ ...entry, contentHash: without })) } : plan);
}
/** Stores vectors. The first ones say how long the vectors of this model are. */
async function store(into: VectorStoreAdapter, key: string, docs: VectorDocument[]): Promise<void> {
  const has = sqlite.query("SELECT 1 FROM vector_index_manifest WHERE model_key = ? AND content_hash LIKE 'sha256:%' LIMIT 1").get(key);
  await (has || !into.replaceDocuments ? into.addDocuments(docs) : into.replaceDocuments(docs));
  markVectors(key, !has);
  enter(key, docs);
}
/** For a start-over: what the old vectors in this folder still say is taken over, before `writeVectors` asks for the others. */
export async function writeKept(from: string): Promise<Kept> {
  const key = keyOf(loadVectorConfig());
  if (!key) return { kept: 0, unknown: false };
  return quietly(async () => keepVectors(from, key, owed(key).docs, async (docs) => store(await ensureVectorStoreConnected(key), key, docs)));
}

/**
 * Is the embedder quick at this moment? One that was too slow is asked for a single word first: a model that was put away to save memory takes a second or
 * two to come back, and is quick after that.
 */
export async function isQuick(): Promise<boolean> {
  const key = keyOf(loadVectorConfig()), model = key && getEmbeddingModels()[key];
  if (!model) return false;
  const embedder = askWith({ timeout: 150, attempts: 1, ask: false }, () => createEmbedderForModel(model));
  await embedder.ask.embed(['word'], 'passage');
  return !embedder.gone();
}

/** Of the notes that wait, a question looks at so many. */
const MOST = 400;
interface How { embedBatch: number; writeBatch: number; ahead: number }
const FAST: How = { embedBatch: 64, writeBatch: 256, ahead: 3 }, SMALL: How = { embedBatch: 32, writeBatch: 32, ahead: 1 };
const ONE_BY_ONE: How = { embedBatch: 1, writeBatch: 1, ahead: 1 };

/** `within`: not more than so many ms, for somebody who waits for an answer. The others get theirs the next time. */
export async function writeVectors(show: (line: string) => void = () => {}, { within = Infinity }: { within?: number } = {}): Promise<Written> {
  const key = keyOf(loadVectorConfig()), hurry = within < Infinity;
  if (!key) return { written: 0, failed: false, waiting: 0 };
  if (hurry && !await embedderAnswers()) return { written: 0, failed: true, waiting: 0 };
  const { docs, none } = owed(key, hurry ? MOST : -1), started = performance.now(), many = docs.length > FAST.writeBatch;
  let written = 0, gone = false, late = false;
  /** Gives back the pieces that got no vector. */
  const run = async (some: VectorDocument[], how: How, attempts: number): Promise<VectorDocument[]> => {
    const into = await ensureVectorStoreConnected(key), patience = { timeout: hurry ? within : 60_000, attempts, ask: !hurry };
    const embedder = askWith(patience, () => createEmbedderForModel(getEmbeddingModels()[key]!)), without: VectorDocument[] = [];
    let last = performance.now();
    for await (const batch of embedAhead(some, embedder.ask, how)) {
      const good = batch.filter((doc) => doc.vector?.length);
      if (good.length) await store(into, key, good);
      without.push(...batch.filter((doc) => !doc.vector?.length).map((doc) => ({ ...doc, vector: undefined })));
      written += good.length;
      const now = performance.now(), seconds = Math.ceil(((now - started) / written) * (docs.length - written) / 1000);
      if (many && written) show(`${Math.floor((100 * written) / docs.length)} % understood${seconds > 2 ? `, about ${seconds} s more` : ''}`);
      late = now - started + (now - last) > within; // there is no time for one more like this
      gone = embedder.gone();
      if (gone || late) break;
      last = now;
    }
    return without;
  };
  if (docs.length) await quietly(async () => {
    const left = await run(hurry ? docs : sortByLength(docs), hurry ? SMALL : FAST, hurry ? 1 : 3);
    if (!left.length || gone || hurry) return;
    const refused = await run(left, ONE_BY_ONE, 1); // one text of a batch was the reason: the others get theirs
    if (!gone) enter(key, refused, 'refused');
  });
  enter(key, none, 'no vector');
  const waiting = waitingNow(), away = gone && !(hurry && (late || await embedderAnswers()));
  oweVectors(!waiting ? '' : gone && !away ? 'slow' : 'next');
  return { written, failed: away, waiting };
}
