/**
 * What another space searched and read while copies of a private note lay in it is on record: the result ids in search_log
 * and document_access, and a saved search in trace_log, with the title and the first words of each hit. An id holds words of the
 * note (`learning_<date>_<slug>`), and GET /api/logs shows it. Once the copies are gone, their entries go from the records of every
 * space but the note's own: nothing says any more whose they were. What was searched stays as it is.
 */
import type { Database } from 'bun:sqlite';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';

const hasTable = (sqlite: Database, name: string) => sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== null;

/** `copies`: ids of rows that were just removed. Returns how many entries were taken out. Inside the caller's transaction. */
export function forgetPrivateIds(sqlite: Database, copies: readonly string[] = []): number {
  const hidden = [...privateSpaces()];
  if (hidden.length === 0) return 0;
  const owner = new Map((sqlite.query(`SELECT id, lower(tenant_id) AS space FROM oracle_documents WHERE lower(tenant_id) IN (${hidden.map(() => '?').join(',')})`).all(...hidden) as Array<{ id: string; space: string }>).map((row) => [row.id, row.space]));
  const gone = new Set(copies);
  const live = sqlite.query("SELECT lower(COALESCE(tenant_id, 'default')) AS space FROM oracle_documents WHERE id = ?");
  /** Is this id, in a record of `space`, a private note of another one, or was it a copy of one? */
  const theirs = (id: unknown, space: string): boolean => {
    if (typeof id !== 'string') return false;
    // a named space's run puts the space before the id: `cedar:<id>_0`
    const of = [id, id.slice(id.indexOf(':') + 1)].flatMap((bare) => { const whole = bare.replace(/__chunk_\d+$/, ''); return [bare, whole, whole.replace(/_\d+$/, '')]; }).map((name) => owner.get(name)).find(Boolean);
    if (of ? of === space : !gone.has(id)) return false;
    return (live.get(id) as { space: string } | null)?.space !== space; // a note the space has now is its own to see
  };
  let taken = 0;
  // A note of another space that was marked as replaced by such a copy: the mark names the copy, and the note is live again.
  if (copies.length) taken += sqlite.query(`UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL
    WHERE superseded_by IN (SELECT value FROM json_each(?1)) AND NOT EXISTS (SELECT 1 FROM oracle_documents n WHERE n.id = oracle_documents.superseded_by)`).run(JSON.stringify(copies)).changes;
  for (const [table, key, column, none] of [['search_log', 'id', 'results', null], ['trace_log', 'trace_id', 'found_files', '[]']] as const) {
    if (!hasTable(sqlite, table)) continue;
    const keep = sqlite.query(`UPDATE ${table} SET ${column} = ? WHERE ${key} = ?`);
    for (const row of sqlite.query(`SELECT ${key} AS id, tenant_id, ${column} AS list FROM ${table} WHERE instr(COALESCE(${column}, ''), '"id"') > 0`).all() as Array<{ id: number | string; tenant_id: string | null; list: string }>) {
      let list: unknown;
      try { list = JSON.parse(row.list); } catch { continue; }
      if (!Array.isArray(list)) continue;
      const space = canonicalSpaceId(row.tenant_id ?? 'default'), left = list.filter((item) => !theirs(item?.id, space));
      if (left.length === list.length) continue;
      keep.run(left.length ? JSON.stringify(left) : none, row.id);
      taken += list.length - left.length;
    }
  }
  if (hasTable(sqlite, 'document_access')) {
    const seen = sqlite.query('SELECT DISTINCT document_id AS id, tenant_id AS tenant FROM document_access').all() as Array<{ id: string; tenant: string | null }>;
    const drop = sqlite.query('DELETE FROM document_access WHERE document_id = ? AND tenant_id IS ?');
    for (const { id, tenant } of seen) if (theirs(id, canonicalSpaceId(tenant ?? 'default'))) taken += drop.run(id, tenant).changes;
  }
  return taken;
}

/** The old name of a moved note holds words of it. A trace of another space that found the file keeps everything but that entry. */
export function forgetPrivateNames(sqlite: Database, owner: string, names: readonly string[]): number {
  if (!names.length || !hasTable(sqlite, 'trace_log')) return 0;
  const gone = new Set(names);
  const isGone = (item: unknown) => { const file = typeof item === 'string' ? item : (item as { path?: unknown } | null)?.path; return typeof file === 'string' && (gone.has(file) || gone.has(file.slice(file.indexOf('ψ/')))); };
  let taken = 0;
  for (const column of ['found_files', 'found_learnings', 'found_retrospectives', 'found_resonance']) {
    const rows = sqlite.query(`SELECT trace_id AS id, lower(COALESCE(tenant_id, 'default')) AS space, ${column} AS list FROM trace_log WHERE instr(COALESCE(${column}, ''), 'ψ/') > 0`).all() as Array<{ id: string; space: string; list: string }>;
    for (const row of rows) {
      if (row.space === owner) continue;
      let list: unknown;
      try { list = JSON.parse(row.list); } catch { continue; }
      if (!Array.isArray(list)) continue;
      const left = list.filter((item) => !isGone(item));
      if (left.length === list.length) continue;
      sqlite.query(`UPDATE trace_log SET ${column} = ? WHERE trace_id = ?`).run(JSON.stringify(left), row.id);
      taken += list.length - left.length;
    }
  }
  return taken;
}
