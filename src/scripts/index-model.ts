#!/usr/bin/env bun
/** Generic embedding model indexer with incremental chunk-hash support. */

import { createEmbedderForModel, createVectorStoreForModel, EMBEDDING_MODELS } from '../vector/factory.ts';
import { createDatabase, oracleDocuments } from '../db/index.ts';
import { count } from 'drizzle-orm';
import { DB_PATH } from '../config.ts';
import { formatIndexProgress, normalizeBatchSize } from './indexer-progress.ts';
import {
  applyVectorIndexPlan,
  loadVectorIndexManifest,
  planVectorIndex,
  writeVectorIndexManifest,
  type VectorIndexPlan,
} from '../indexer/vector-index-manifest.ts';
import { verifyVectorIndex } from '../indexer/vector-index-verify.ts';
import type { VectorDocument } from '../vector/types.ts';
import { manifestPrivateIds, replaceRefusal, selectVectorRows, type DbVectorRow } from './index-model-rows.ts';
import { applyVectorIndexPlanAhead } from '../indexer/vector-index-ahead.ts';
import { filterVectorDocs } from '../indexer/vector-doc-filter.ts';
import { resolveEndpointEmbedder } from '../vector/embedder-resolver.ts';

const args = process.argv.slice(2);
const modelKey = args.find((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--also');
const flags = new Set(args.filter((arg) => arg.startsWith('--')));

if (!modelKey || !EMBEDDING_MODELS[modelKey] || flags.has('--help')) {
  console.error('Usage: bun src/scripts/index-model.ts <model> [--incremental] [--dry-run] [--force] [--serial] [--all-docs] [--drop-private] [--also url=model]');
  console.error(`Available models: ${Object.keys(EMBEDDING_MODELS).join(', ')}`);
  process.exit(flags.has('--help') ? 0 : 1);
}

const selectedModelKey = modelKey;
const preset = EMBEDDING_MODELS[selectedModelKey];
// 64 per request was the ANE app's best batch (163.7 texts/s, ane-oracle 2026-10-01). The Ollama
// provider reads the same variable to split its requests, so set it before the provider exists.
process.env.ORACLE_EMBED_BATCH_SIZE ||= '64';
const BATCH_SIZE = normalizeBatchSize(process.env.ORACLE_EMBED_BATCH_SIZE, 64);
const EMBED_AHEAD = normalizeBatchSize(process.env.ORACLE_EMBED_AHEAD, 3);
const dryRun = flags.has('--dry-run');
const force = flags.has('--force');
const serial = flags.has('--serial');
const keepAll = flags.has('--all-docs');
const dropPrivate = flags.has('--drop-private');
// --also <url>=<model>: a second embedder of the SAME model (e.g. Ollama embeddinggemma on the GPU
// beside the ANE app). Both pull work as they free up. Repeatable.
const also = args.flatMap((arg, i) => (arg === '--also' && args[i + 1] ? [args[i + 1]] : []));

async function main() {
  console.log(`=== ${selectedModelKey} Indexer ===`);
  console.log(`DB: ${DB_PATH}`);
  console.log(`Collection: ${preset.collection}`);
  console.log(`Model: ${preset.model}`);
  console.log(`Adapter: ${preset.adapter || 'lancedb'}`);
  console.log(`Batch size: ${BATCH_SIZE}${serial ? ' (serial)' : `, shortest first, ${EMBED_AHEAD} requests ahead`}`);
  console.log(`Mode: ${force ? 'force rebuild' : 'incremental'}${dryRun ? ' dry-run' : ''}`);

  const { db, sqlite } = createDatabase(DB_PATH);
  const [{ total: docCount }] = db.select({ total: count() }).from(oracleDocuments).all();
  const rows = selectVectorRows(sqlite);
  const filtered = filterVectorDocs(rows.map(vectorDoc), keepAll ? { minChars: 0, keepLearnOrigin: true } : {});
  const docs = filtered.kept;
  const previous = loadVectorIndexManifest(db, selectedModelKey);
  // Private-space vectors a past version wrote stay out of stale pruning; --drop-private lets the run remove them (#3383).
  const privateKept = manifestPrivateIds(sqlite, previous);
  const plan = planVectorIndex(docs, previous, selectedModelKey, { force, keepIds: dropPrivate ? undefined : privateKept });
  const startTime = Date.now();

  console.log(`Documents: ${docCount}`);
  console.log(`Skipped for vectors: ${filtered.learnOrigin} under ψ/learn/**/origin, ${filtered.tooShort} under 40 chars${keepAll ? ' (--all-docs)' : ''}`);
  console.log(`Chunks: ${plan.total}; changed: ${plan.changedDocs.length}; stale: ${plan.staleIds.length}; skipped: ${plan.skipped}`);

  if (dryRun) {
    printSummary(rows, plan, { embedded: plan.changedDocs.length, errors: 0, startTime, dryRun, force });
    sqlite.close();
    return;
  }

  const store = createVectorStoreForModel(preset);
  const embedders = [createEmbedderForModel(preset), ...also.map((spec) => {
    const [url, model] = spec.split('=');
    return resolveEndpointEmbedder(url, model, preset.embedder?.dimensions);
  })];
  const shares: number[] = [];
  await store.connect();

  const refusal = replaceRefusal({ force, canDelete: !!store.deleteDocuments, privateCount: privateKept.size, dropPrivate });
  if (refusal) {
    console.error(refusal);
    await store.close();
    sqlite.close();
    process.exit(1);
  }

  try {
    const applyOpts = {
      batchSize: BATCH_SIZE,
      replaceBaseline: previous.size === 0 || force,
      onProgress: (indexed: number, total: number, action: 'embedded' | 'replaced') =>
        logProgress(action === 'replaced' ? 'Rebuilt' : 'Embedded', indexed, total, startTime),
    };
    const applied = serial
      ? await applyVectorIndexPlan(store, plan, applyOpts)
      : await applyVectorIndexPlanAhead(store, plan, embedders, {
        ...applyOpts, embedBatch: BATCH_SIZE, writeBatch: BATCH_SIZE * 8, ahead: EMBED_AHEAD, shares,
      });
    if (!serial && embedders.length > 1) {
      console.log(`Shares: ${shares.map((n, i) => `${i === 0 ? 'primary' : also[i - 1]} ${n}`).join(', ')}`);
    }
    // Every chunk the plan holds must be in the store afterwards — diff the exact id sets (#2954).
    const verified = await verifyVectorIndex(store, plan.docs.map((doc) => doc.id));
    const missing = [...new Set([...applied.failedIds, ...verified.missingIds])];
    writeVectorIndexManifest(db, plan, missing);
    printSummary(rows, plan, { embedded: applied.embedded, errors: applied.errors + verified.missingIds.filter((id) => !applied.failedIds.includes(id)).length, startTime, dryRun, force, missing, verified: verified.checked });
    if (missing.length > 0) {
      console.error(`Vector index is missing ${missing.length} chunk(s): ${missing.slice(0, 20).join(', ')}`);
      process.exitCode = 1;
    }
  } finally {
    await store.close();
    sqlite.close();
  }
}

function vectorDoc(row: DbVectorRow): VectorDocument {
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

function logProgress(label: string, indexed: number, total: number, startTime: number): void {
  const progress = formatIndexProgress({ indexed, total, startTimeMs: startTime });
  console.log(`  ${label} ${indexed}/${total} chunks — ${progress.rate}/s — ETA ${progress.eta}s`);
}

function printSummary(
  rows: DbVectorRow[],
  plan: VectorIndexPlan,
  result: { embedded: number; errors: number; startTime: number; dryRun: boolean; force: boolean; missing?: string[]; verified?: boolean },
): void {
  const durationMs = Date.now() - result.startTime;
  const summary = {
    scanned_files: new Set(rows.map((row) => row.source_file)).size,
    total_chunks: plan.total,
    skipped: result.force ? 0 : plan.skipped,
    embedded: result.embedded,
    deleted: plan.staleIds.length,
    errors: result.errors,
    missing_ids: result.missing ?? [],
    verified: result.verified ?? false,
    dry_run: result.dryRun,
    force: result.force,
    duration_ms: durationMs,
  };
  console.log('\n=== Done ===');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch(e => {
  console.error('Indexer failed:', e);
  process.exit(1);
});
