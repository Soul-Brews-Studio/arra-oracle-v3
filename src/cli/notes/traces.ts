/** What the traces say about the files in a shared folder. */
import type { Database } from 'bun:sqlite';
import { traceWrote } from '@/indexer/file-evidence.ts';
import { traceFilesIn } from '@/indexer/other-space-notes.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';

export type TraceRef = { space: string; query: string; created_at: number };
/** Is it a file of one of these traces? It repeats the question of the one that wrote it. That a trace names a file says nothing: anybody may list one. A private trace is judged by itself: it opens none. */
export const wroteIt = (traces: TraceRef[] | undefined, file: string): boolean => (traces ?? []).some(({ space, query }) => isPrivateSpace(space) || traceWrote(file, query) === true);
/** A row or a trace names exactly this file. After a move a trace names it by its new name, which has no `_trace-` in it. */
export const namesFile = (sqlite: Database, file: string) => sqlite.query('SELECT 1 FROM oracle_documents WHERE source_file = ? LIMIT 1').get(file) !== null
  || sqlite.query("SELECT 1 FROM trace_log WHERE instr(COALESCE(found_learnings, ''), ?) > 0 LIMIT 1").get(JSON.stringify(file)) !== null;

/** Every file a trace says it wrote as a learning, with the traces that name it. */
export function tracesNaming(sqlite: Database): Map<string, TraceRef[]> {
  const out = new Map<string, TraceRef[]>();
  if (!sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'trace_log'").get()) return out;
  const rows = sqlite.query("SELECT tenant_id, query, found_learnings, created_at FROM trace_log WHERE instr(COALESCE(found_learnings, ''), '_trace-') > 0").all() as Array<{ tenant_id: string | null; query: string; found_learnings: string; created_at: number }>;
  for (const row of rows) for (const file of traceFilesIn(row.found_learnings)) {
    out.set(file, [...(out.get(file) ?? []), { space: (row.tenant_id ?? DEFAULT_TENANT_ID).toLowerCase(), query: row.query, created_at: row.created_at }]);
  }
  return out;
}

/** The traces that name a file the move took home. */
export function movedOf(sqlite: Database, file: string): TraceRef[] {
  if (!sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'trace_log'").get()) return [];
  return (sqlite.query("SELECT tenant_id, query, created_at FROM trace_log WHERE instr(COALESCE(found_learnings, ''), ?) > 0").all(JSON.stringify(file)) as Array<{ tenant_id: string | null; query: string; created_at: number }>)
    .map((row) => ({ space: (row.tenant_id ?? DEFAULT_TENANT_ID).toLowerCase(), query: row.query, created_at: row.created_at }));
}

export function tracesOf(sqlite: Database, space: string): Array<{ trace_id: string; found_learnings: string }> {
  return sqlite.query(`SELECT trace_id, found_learnings FROM trace_log
    WHERE lower(tenant_id) = ? AND instr(COALESCE(found_learnings, ''), '_trace-') > 0`).all(space) as Array<{ trace_id: string; found_learnings: string }>;
}
