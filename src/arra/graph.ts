/**
 * The memory graph for the hub UI (#3110 graph view): documents, concepts, sources, vaults,
 * hub nodes and RETIRED.md rows as nodes; tagged_with, comes_from, synced_from, superseded_by,
 * joined and recorded_in / retires as edges. Kinds and edge names follow arraOntology(), so the
 * Graph view is an instance of what the Ontology view shows.
 */

import fs from 'fs';
import path from 'path';
import type { Database } from 'bun:sqlite';
import { sourceOf, SELF } from './status.ts';
import { dataDir, readConfig, readHubs, readHubState } from './state.ts';
import { currentTenantId } from '../middleware/tenant.ts';
import { ftsContentIn } from '../search/fts-lookup.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export type GraphKind = 'Document' | 'Concept' | 'Source' | 'Vault' | 'Node' | 'RetiredEntry';
export interface GraphNode { id: string; kind: GraphKind; label: string; source?: string; type?: string; superseded?: boolean; detail?: string }
export interface GraphEdge { from: string; to: string; kind: string }
export interface MemoryGraph { nodes: GraphNode[]; edges: GraphEdge[]; sources: string[]; omitted: { documents: number; concepts: number } }

const MAX_CONCEPTS = 60;

interface DocRow { id: string; type: string; source_file: string; concepts: string; origin: string | null; superseded_by: string | null; content: string | null }

const titleOf = (content: string | null, file: string) =>
  (content?.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').trim() || path.basename(file)).slice(0, 60);

function parseConcepts(raw: string): string[] {
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string' && !!c.trim()).map((c) => c.trim().toLowerCase()) : []; }
  catch { return []; }
}

/** RETIRED.md rows: | when | thing | why | successor | how to bring back | by | */
export function readRetired(file: string): Array<{ when: string; thing: string; why: string; successor: string; by: string }> {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf-8').split('\n')
    .filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}T/.test(l))
    .map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|')))
    .map(([when, thing, why, successor, , by]) => ({ when, thing, why, successor, by }));
}

/**
 * Which documents a graph draws: one tenant, optionally one source, newest first. tenant_id is NOT NULL (migration
 * 0022), so a plain `=` walks idx_documents_tenant_indexed backwards and stops after `limit` rows. The old
 * COALESCE(d.tenant_id, 'default') could use no index: every Graph tab sorted all 524k rows on the server thread,
 * 9.1 s, and the whole Studio waited (2026-12-07).
 */
export function graphQuery(source: string | undefined, tenant: string): { where: string; params: string[] } {
  const sourceWhere = source === SELF ? "(d.origin IS NULL OR d.origin NOT LIKE 'hub:%')" : source ? 'd.origin = ?' : '1=1';
  return { where: `WHERE ${sourceWhere} AND d.tenant_id = ?`, params: [...(source && source !== SELF ? [source] : []), tenant] };
}

export const GRAPH_ROWS_SQL = (where: string) => `SELECT d.id, d.type, d.source_file, d.concepts, d.origin, d.superseded_by
    FROM oracle_documents d ${where} ORDER BY d.indexed_at DESC LIMIT ?`;

/**
 * `total` and `sources` walk every document. GET /api/arra/graph passes them from the count worker's cache
 * (src/db/cached-inventory.ts); without them they are counted here, as the CLI and the tests do.
 */
export function buildGraph(sqlite: Database, opts: { source?: string; limit?: number; total?: number; sources?: string[] } = {}, dir = dataDir()): MemoryGraph {
  const limit = Math.max(1, Math.min(opts.limit ?? 150, 1000));
  // One tenant per graph, like search and stats: the default graph no longer draws hosted oracles' notes.
  const tenant = currentTenantId() ?? 'default';
  const { where: inSpace, params } = graphQuery(opts.source, tenant), where = `${inSpace}${openRows(sqlite)}`;
  const total = opts.total ?? (sqlite.query(`SELECT COUNT(*) AS n FROM oracle_documents d ${where}`).get(...params) as { n: number }).n;
  // Documents first, text second. oracle_fts.id is UNINDEXED, so the old LEFT JOIN ON f.id = d.id scanned
  // the whole FTS table once per document row: on a 328k-row hub one Graph tab held the server for
  // minutes (2026-11-30). Now: pick the rows, then read their text in ONE pass over the FTS table.
  const rows = sqlite.query(GRAPH_ROWS_SQL(where)).all(...params, limit) as DocRow[];
  if (rows.length) {
    const text = new Map((sqlite.query(ftsContentIn(rows.length))
      .all(...rows.map((r) => r.id)) as Array<{ id: string; content: string }>).map((t) => [t.id, t.content]));
    for (const r of rows) r.content = text.get(r.id) ?? null;
  }

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const add = (n: GraphNode) => { if (!nodes.has(n.id)) nodes.set(n.id, n); };
  const docId = (id: string) => `doc:${id}`;

  const conceptUse = new Map<string, number>();
  for (const r of rows) for (const c of new Set(parseConcepts(r.concepts))) conceptUse.set(c, (conceptUse.get(c) ?? 0) + 1);
  // Auto-derived concepts are many and mostly used once: past a dozen documents keep only shared
  // ones, at most MAX_CONCEPTS of the most used, so the picture stays readable.
  const minUse = rows.length > 12 ? 2 : 1;
  const kept = new Set([...conceptUse].filter(([, n]) => n >= minUse).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, MAX_CONCEPTS).map(([c]) => c));

  for (const r of rows) {
    const source = sourceOf(r.origin);
    add({ id: docId(r.id), kind: 'Document', label: titleOf(r.content, r.source_file), source, type: r.type, superseded: !!r.superseded_by, detail: r.id });
    add({ id: `source:${source}`, kind: 'Source', label: source });
    edges.push({ from: docId(r.id), to: `source:${source}`, kind: 'comes_from' });
    for (const c of new Set(parseConcepts(r.concepts))) if (kept.has(c)) {
      add({ id: `concept:${c}`, kind: 'Concept', label: c });
      edges.push({ from: docId(r.id), to: `concept:${c}`, kind: 'tagged_with' });
    }
  }
  for (const r of rows) if (r.superseded_by && nodes.has(docId(r.superseded_by))) edges.push({ from: docId(r.id), to: docId(r.superseded_by), kind: 'superseded_by' });

  const config = readConfig(dir);
  const vaultFiles: Array<{ id: string; file: string }> = [];
  for (const v of config?.vaults ?? []) {
    const id = `vault:${v.name}`;
    add({ id, kind: 'Vault', label: v.name, detail: 'local vault' });
    if (nodes.has(`source:hub:${v.name}`)) edges.push({ from: `source:hub:${v.name}`, to: id, kind: 'synced_from' });
    vaultFiles.push({ id, file: path.join(v.path, 'RETIRED.md') });
  }
  for (const h of readHubs(dir)) {
    const id = `vault:hub:${h.name}`;
    add({ id, kind: 'Vault', label: `${h.name} (on hub)`, detail: 'vault served by a joined hub' });
    if (nodes.has(`source:hub:${h.name}`)) edges.push({ from: `source:hub:${h.name}`, to: id, kind: 'synced_from' });
  }
  if (config?.hub) {
    const hubVault = config.vaults[0] ? `vault:${config.vaults[0].name}` : null;
    for (const n of readHubState(dir).nodes) {
      add({ id: `node:${n.id}`, kind: 'Node', label: n.label, detail: `${n.id} · ${n.status}` });
      if (hubVault) edges.push({ from: `node:${n.id}`, to: hubVault, kind: 'joined' });
    }
  }
  if (!config?.vaults.length) vaultFiles.push({ id: '', file: path.join(dir, 'RETIRED.md') });
  for (const { id, file } of vaultFiles) readRetired(file).forEach((row, i) => {
    const rid = `retired:${id || 'local'}:${i}`;
    add({ id: rid, kind: 'RetiredEntry', label: row.thing.slice(0, 48), detail: `${row.when} · ${row.why} · successor ${row.successor}` });
    if (id) edges.push({ from: rid, to: id, kind: 'recorded_in' });
    const named = row.thing.match(/hub node (\S+)/)?.[1];
    if (named && nodes.has(`node:${named}`)) edges.push({ from: rid, to: `node:${named}`, kind: 'retires' });
  });

  const sources = opts.sources ?? (sqlite.query(`SELECT DISTINCT COALESCE(origin, '') AS o FROM oracle_documents d WHERE tenant_id = ?${openRows(sqlite)}`).all(tenant) as Array<{ o: string }>)
    .map((r) => sourceOf(r.o || null));
  return {
    nodes: [...nodes.values()], edges, sources: [...new Set(sources)].sort(),
    omitted: { documents: Math.max(0, total - rows.length), concepts: conceptUse.size - kept.size },
  };
}
