import type { Database } from 'bun:sqlite';
import { openRows } from '@/indexer/closed-notes.ts';

/** One superseded note in a lineage. */
export interface ChainLink { id: string; title: string; source_file: string; /** ISO time, like `superseded_at` on a search result. */ superseded_at: string | null; reason: string | null }

export interface Lineage {
  /** Superseded notes, oldest -> newest, matched note included. */
  chain: ChainLink[];
  /** The newest note that is not superseded; null when the last successor is missing or the walk ran into a cycle. */
  live: { id: string } | null;
  /** The last note we reached: `live` when there is one, else the newest superseded note. */
  newestId: string;
}

type Row = { id: string; source_file: string; superseded_by: string | null; superseded_at: number | null; superseded_reason: string | null };
const MAX_HOPS = 25;

const basename = (file: string) => file.split('/').pop()?.replace(/\.md$/i, '') ?? file;

/** Title of a note: first non-empty line of its text, else its file name. */
export function titleOf(sqlite: Database, id: string, sourceFile: string): string {
  try {
    const row = sqlite.query('SELECT COALESCE((SELECT o.content FROM oracle_document_content o WHERE o.id = c0), c1) AS content FROM oracle_fts_content WHERE c0 = ? LIMIT 1').get(id) as { content: string } | null;
    const body = (row?.content ?? '').replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/, '');
    const first = body.split('\n').map((l) => l.trim()).find(Boolean)?.replace(/^#+\s*/, '');
    if (first) return first.length > 120 ? `${first.slice(0, 119)}…` : first;
  } catch { /* no FTS tables */ }
  return basename(sourceFile);
}

/** The lineage plus its live end as the last link (superseded_at and reason null): what the Superseded tab shows. */
export function chainToCurrent(sqlite: Database, startId: string): ChainLink[] {
  const { chain, live } = lineageOf(sqlite, startId);
  if (!live) return chain;
  const d = sqlite.query(`SELECT source_file FROM oracle_documents WHERE id = ?${openRows(sqlite, 'oracle_documents')} AND tenant_id = (SELECT tenant_id FROM oracle_documents WHERE id = ?)`).get(live.id, startId) as { source_file: string } | null;
  return d ? [...chain, { id: live.id, title: titleOf(sqlite, live.id, d.source_file), source_file: d.source_file, superseded_at: null, reason: null }] : chain;
}

/**
 * The lineage a superseded note belongs to: forward through `superseded_by` to the live note (or to the last note we
 * can find), and back through the notes that point at it. Bounded, and a cycle ends the walk instead of looping.
 */
export function lineageOf(sqlite: Database, startId: string): Lineage {
  // Every lookup is bound to the tenant of the START note (#3383): all-spaces search mixes tenants, so the walk may not
  // follow a pointer into another one.
  const open = openRows(sqlite, 'oracle_documents');
  const cols = 'id, source_file, superseded_by, superseded_at, superseded_reason';
  const start = sqlite.query('SELECT tenant_id FROM oracle_documents WHERE id = ?').get(startId) as { tenant_id: string } | null;
  const tenant = start?.tenant_id ?? 'default';
  const byIdQ = sqlite.query(`SELECT ${cols} FROM oracle_documents WHERE id = ? AND tenant_id = ?${open}`);
  const pointingAtQ = sqlite.query(`SELECT ${cols} FROM oracle_documents WHERE superseded_by = ? AND tenant_id = ?${open}`);
  const byId = { get: (id: string) => byIdQ.get(id, tenant) };
  const pointingAt = { all: (id: string) => pointingAtQ.all(id, tenant) };
  const links = new Map<string, Row>();
  let live: { id: string } | null = null;
  let newestId = startId;

  let cur = byId.get(startId) as Row | null;
  for (let hop = 0; cur && hop < MAX_HOPS; hop++) {
    if (!cur.superseded_by) { live = { id: cur.id }; newestId = cur.id; break; }
    if (links.has(cur.id)) break; // cycle
    links.set(cur.id, cur);
    newestId = cur.id;
    const next = byId.get(cur.superseded_by) as Row | null;
    if (!next) break; // successor missing
    newestId = next.id;
    cur = next;
  }
  // back: whatever was superseded by a note in the chain
  const queue = [startId];
  for (let i = 0; queue.length && i < MAX_HOPS * 4; i++) {
    for (const prev of pointingAt.all(queue.shift()!) as Row[]) {
      if (links.has(prev.id)) continue;
      links.set(prev.id, prev);
      queue.push(prev.id);
    }
  }
  const ordered = [...links.values()].sort((a, b) => (a.superseded_at ?? 0) - (b.superseded_at ?? 0) || a.id.localeCompare(b.id));
  if (!live && ordered.length) newestId = ordered[ordered.length - 1].id;
  return {
    live,
    newestId,
    chain: ordered.map((r) => ({ id: r.id, title: titleOf(sqlite, r.id, r.source_file), source_file: r.source_file, superseded_at: r.superseded_at ? new Date(r.superseded_at).toISOString() : null, reason: r.superseded_reason })),
  };
}
