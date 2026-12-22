import { Database } from 'bun:sqlite';
import { DB_PATH } from '@/config.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { othersHaveDocs } from '@/indexer/other-tenants.ts';
import { collectDocuments, collectSecurityCorpus } from '@/indexer/collectors.ts';
import { chunkDocumentsForIndexing } from '@/indexer/chunker.ts';
import { parseDistillationFile, parseLearningFile, parseResonanceFile, parseRetroFile } from '@/indexer/parser.ts';
import { createIndexerConfig, resolveIndexerRepoRoot } from '@/indexer/runner.ts';
import type { OracleDocument } from '@/types.ts';
import type { VectorDocument } from '@/vector/types.ts';
import { FTS_BY_ID } from '@/search/fts-lookup.ts';
import { PRIVATE_NO_VECTOR_INDEX, privateIndexRefusal } from '@/indexer/private-index-refusal.ts';
import { withBusyTimeout } from '@/db/busy-timeout.ts';
import { keepOwnVaultDocs } from './vault-owner-filter.ts';

export type VectorIndexSource = 'auto' | 'vault' | 'sqlite';

export interface LoadedVectorIndexDocuments {
  source: Exclude<VectorIndexSource, 'auto'>;
  docs: VectorDocument[];
  repoRoot?: string;
  /** Another space holds documents: a rebuild must upsert, not replace the collection (#3374). */
  othersHaveDocs: boolean;
}

export function resolveVectorIndexSource(value?: string | null): VectorIndexSource {
  const raw = (value || process.env.VECTOR_INDEX_SOURCE || process.env.ORACLE_VECTOR_INDEX_SOURCE || 'auto').toLowerCase();
  return raw === 'vault' || raw === 'sqlite' ? raw : 'auto';
}

/** Stamped like the sqlite source (#3388): a vector whose document row is gone still says whose it was. */
function toVectorDocs(documents: OracleDocument[]): VectorDocument[] {
  const tenantId = activeTenantId();
  return documents.map(doc => ({
    id: doc.id,
    document: doc.content,
    metadata: {
      type: doc.type,
      tenant_id: tenantId,
      source_file: doc.source_file,
      concepts: JSON.stringify(doc.concepts),
      ...(doc.project && { project: doc.project }),
      ...(doc.chunk_index !== undefined && { chunk_index: doc.chunk_index }),
      ...(doc.line_start !== undefined && { line_start: doc.line_start }),
      ...(doc.line_end !== undefined && { line_end: doc.line_end }),
    },
  }));
}

function anyOtherSpace(dbPath: string): boolean {
  let sqlite: Database | undefined;
  try {
    sqlite = withBusyTimeout(new Database(dbPath, { readonly: true }));
    return othersHaveDocs(sqlite, activeTenantId());
  } catch {
    return false;
  } finally {
    sqlite?.close();
  }
}

export function loadVaultVectorDocuments(repoRoot = resolveIndexerRepoRoot(), dbPath = DB_PATH): LoadedVectorIndexDocuments {
  const config = createIndexerConfig(repoRoot);
  const shared = { config, seenContentHashes: new Set<string>() };
  const documents: OracleDocument[] = [
    ...collectDocuments({ ...shared, subdir: 'resonance', parseFn: parseResonanceFile, label: 'resonance' }),
    ...collectDocuments({ ...shared, subdir: 'learnings', parseFn: parseLearningFile, label: 'learning' }),
    ...collectDocuments({ ...shared, subdir: 'retrospectives', parseFn: parseRetroFile, label: 'retrospective' }),
    ...collectDocuments({ ...shared, subdir: 'distillations', parseFn: parseDistillationFile, label: 'distillation' }),
    ...collectSecurityCorpus(shared),
  ];

  return { source: 'vault', repoRoot, docs: keepOwnVaultDocs(toVectorDocs(chunkDocumentsForIndexing(documents)), dbPath, activeTenantId()), othersHaveDocs: anyOtherSpace(dbPath) };
}

export function loadSqliteVectorDocuments(dbPath = DB_PATH): LoadedVectorIndexDocuments {
  if (privateIndexRefusal()) throw new Error(PRIVATE_NO_VECTOR_INDEX);
  const sqlite = withBusyTimeout(new Database(dbPath, { readonly: true }));
  try {
    const tenantId = activeTenantId();
    const hasTenantId = sqlite.prepare(`PRAGMA table_info(oracle_documents)`).all()
      .some((row) => (row as { name?: string }).name === 'tenant_id');
    const tenantExpr = hasTenantId ? 'd.tenant_id' : '?';
    // Column present: always scoped. A database from before tenants holds default's notes only.
    const tenantWhere = hasTenantId ? 'WHERE d.tenant_id = ?' : (tenantId === 'default' ? '' : 'WHERE 0');
    const params = [tenantId];
    const rows = sqlite.prepare(`
      SELECT d.id, ${tenantExpr} as tenant_id, d.type, GROUP_CONCAT(f.content, '\n') as content,
             d.source_file, d.concepts, d.project, d.created_at
      FROM oracle_documents d
      JOIN ${FTS_BY_ID} f ON d.id = f.id
      ${tenantWhere}
      GROUP BY d.id
      ORDER BY d.created_at DESC
    `).all(...params) as Array<{
      id: string; tenant_id: string; type: string; content: string;
      source_file: string; concepts: string; project: string | null;
      created_at: string;
    }>;

    return {
      source: 'sqlite',
      othersHaveDocs: hasTenantId && othersHaveDocs(sqlite, tenantId),
      docs: rows.map(row => ({
        id: row.id,
        document: row.content,
        metadata: {
          type: row.type,
          tenant_id: row.tenant_id,
          source_file: row.source_file,
          concepts: row.concepts,
          ...(row.project && { project: row.project }),
        },
      })),
    };
  } finally {
    sqlite.close();
  }
}

export function loadVectorIndexDocuments(opts: {
  source?: string | null;
  repoRoot?: string | null;
  dbPath?: string;
} = {}): LoadedVectorIndexDocuments {
  const source = resolveVectorIndexSource(opts.source);
  if (source !== 'sqlite') {
    const vault = loadVaultVectorDocuments(opts.repoRoot ? resolveIndexerRepoRoot(opts.repoRoot) : undefined, opts.dbPath);
    if (source === 'vault' && vault.docs.length === 0) {
      throw new Error(`Refusing vault vector reindex: found 0 vault documents at ${vault.repoRoot}`);
    }
    if (vault.docs.length > 0) return vault;
  }
  return loadSqliteVectorDocuments(opts.dbPath);
}
