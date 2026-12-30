// GET /api/map3d's body, built on the count worker's scan lane (src/db/count-worker.ts) and handed back as the JSON
// text itself. On a 530k-document index the server thread spent ~10 s here (two queries, 50,000 objects, 52 MB of
// JSON) and every other request waited, so the Studio chip read "offline" (2026-12-07). Pure: takes the connection.
import type { Database } from 'bun:sqlite';
import { FTS_BY_ID } from '../search/fts-lookup.ts';
import { openRows } from '@/indexer/closed-notes.ts';

type Map3dDoc = {
  id: string; type: string; title: string; source_file: string; concepts: string[];
  project: string | null; x: number; y: number; z: number; created_at: string | null;
};
type Map3dResult = {
  documents: Map3dDoc[];
  total: number;
  pca_info: { variance_explained: number[]; n_vectors: number; n_dimensions: number; computed_at: string };
};
type DocRow = {
  id: string; type: string; source_file: string; concepts: string | null;
  project: string | null; created_at: number | null;
};

const MAP3D_DOC_LIMIT = 50_000;

function emptyResult(): Map3dResult {
  return {
    documents: [],
    total: 0,
    pca_info: { variance_explained: [], n_vectors: 0, n_dimensions: 3, computed_at: new Date().toISOString() },
  };
}

function concepts(value: string | null): string[] {
  try { return value ? JSON.parse(value) : []; } catch { return []; }
}

function title(sourceFile: string): string {
  return (sourceFile.split('/').pop() || sourceFile).replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');
}

function hash(str: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    value ^= str.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return ((value >>> 0) % 10000) / 10000;
}

function point(index: number, total: number, row: DocRow) {
  if (total <= 1) return { x: 0, y: 0, z: 0 };
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (index / (total - 1)) * 2;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const angle = index * goldenAngle + hash(`${row.project ?? ''}:${row.source_file}`) * Math.PI * 2;
  return { x: radius * Math.cos(angle), y, z: radius * Math.sin(angle) };
}

// Rows newest first straight off idx_documents_tenant_indexed: 93 ms for 50,000 rows. With an `id` tie-break in the
// ORDER BY SQLite sorted the whole tenant in a temp B-tree instead (1,354 ms).
// No COUNT here: counting every live document took 2.7 s cold on its own. The route takes the total from the document
// inventory (src/db/cached-inventory.ts), which the count lane keeps anyway.
export function map3dRowsSql(tenantId?: string | null, open = ''): { rows: string; params: string[] } {
  const where = tenantId ? 'd.tenant_id = ? AND' : '';
  const live = `EXISTS (SELECT 1 FROM ${FTS_BY_ID} f WHERE f.id = d.id)`;
  return {
    rows: `SELECT d.id, d.type, d.source_file, d.concepts, d.project, d.created_at FROM oracle_documents d
      WHERE ${where} ${live}${open} ORDER BY d.indexed_at DESC LIMIT ?`,
    params: tenantId ? [tenantId] : [],
  };
}

function dbRows(db: Database, tenantId?: string | null) {
  const sql = map3dRowsSql(tenantId, openRows(db));
  return db.prepare(sql.rows).all(...sql.params, MAP3D_DOC_LIMIT) as DocRow[];
}

export function buildMap3d(db: Database, tenantId?: string | null, total = 0): Map3dResult {
  const rows = dbRows(db, tenantId);
  if (!rows.length) return emptyResult();
  const documents = rows.map((row, i) => {
    const p = point(i, rows.length, row);
    return {
      id: row.id,
      type: row.type,
      title: title(row.source_file),
      source_file: row.source_file,
      concepts: concepts(row.concepts).slice(0, 10),
      project: row.project,
      x: +p.x.toFixed(6),
      y: +p.y.toFixed(6),
      z: +p.z.toFixed(6),
      created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
    };
  });
  return {
    documents,
    total,
    pca_info: { variance_explained: [], n_vectors: total, n_dimensions: 3, computed_at: new Date().toISOString() },
  };
}

/** The globe's documents as JSON text (`{"documents":[...]}`): a worker hands back one string, cheaper to copy than
 *  50,000 objects. withTotal adds the live total and pca_info in front. */
export function buildMap3dBody(db: Database, tenantId?: string | null): string {
  return JSON.stringify({ documents: buildMap3d(db, tenantId).documents });
}

/** The full response, total and pca_info first, without parsing the 25 MB of documents again. */
export function withTotal(body: string, total: number, computedAt = new Date().toISOString()): string {
  const pca = { variance_explained: [], n_vectors: total, n_dimensions: 3, computed_at: computedAt };
  return `{"total":${total},"pca_info":${JSON.stringify(pca)},${body.slice(1)}`;
}
