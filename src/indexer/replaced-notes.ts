/**
 * What replaced a note, as its file says it (note-head.ts), for the rows an index run makes NEW. A row that is there already keeps what it has.
 *
 * The old note is marked with its first write, so it is never current for a moment. Its successor may come later in the run: until then the row
 * names the id that note will get, and at the end of the run `pointToSuccessors` sets the pointer to the row that is there. One whose successor is
 * in no index stays marked, and the run counts it. The database refuses a pointer into another space, and a circle of rows that are there: neither is
 * ever tried. A circle it cannot see yet, over the id of a note that comes later, is not made either: every later question along it would never end.
 */
import type { Database } from 'bun:sqlite';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import type { OracleDocument } from '../types.ts';
import { isPartOf } from './index-copy.ts';

type Marked = Pick<OracleDocument, 'id' | 'source_file' | 'head'>;
/** The id a note has in this space: as its file says it, and as an index run of a named space gives it. */
const namesOf = (by: string, space: string) => (space === DEFAULT_TENANT_ID || by.startsWith(`${space}:`) ? [by] : [by, `${space}:${by}`]);

function asker(sqlite: Database, space: string) {
  const spaceOf = sqlite.query('SELECT tenant_id AS space FROM oracle_documents WHERE id = ?');
  const inCircle = sqlite.query(`WITH RECURSIVE chain(id) AS (SELECT ?1 UNION SELECT superseded_by FROM oracle_documents JOIN chain USING (id)
    WHERE superseded_by IS NOT NULL) SELECT 1 FROM chain WHERE id = ?2`);
  const parts = sqlite.query("SELECT id FROM oracle_documents WHERE tenant_id = ?1 AND id > ?2 || '_' AND id < ?2 || '`' ORDER BY id");
  const holder = (id: string) => (spaceOf.get(id) as { space: string | null } | null)?.space ?? null;
  const may = (id: string, own: string) => id !== own && !inCircle.get(id, own);
  return {
    /** The row that is there: the note's own, else the first of its sections. */
    there: (by: string, own: string) => namesOf(by, space).find((id) => holder(id) === space && may(id, own))
      ?? namesOf(by, space).flatMap((id) => (parts.all(space, id) as Array<{ id: string }>).map((row) => row.id).filter((part) => isPartOf(part, id) && may(part, own)))[0],
    /** The id it will have, when no row has it now. */
    later: (by: string, own: string) => { const id = namesOf(by, space).at(-1)!; return id !== own && spaceOf.get(id) === null ? id : null; },
  };
}

/** The mark a new row gets from its file, one question for a whole run. */
export function replacedReader(sqlite: Database, space: string, now: number) {
  let ask: ReturnType<typeof asker> | null = null;
  return (doc: Marked): { supersededBy?: string | null; supersededAt?: number | null; supersededReason?: string | null } => {
    const mark = doc.head?.replaced;
    if (!mark) return {};
    ask ??= asker(sqlite, space);
    const by = mark.by ? ask.there(mark.by, doc.id) ?? ask.later(mark.by, doc.id) : null;
    return { supersededBy: by, supersededAt: mark.at ?? (by ? null : now), supersededReason: mark.reason };
  };
}

/** After a run: each old note points to the row its successor has. Answers how many of them were replaced by a note that is not here. */
export function pointToSuccessors(sqlite: Database, space: string, documents: Marked[]): number {
  const marked = documents.filter((doc) => doc.head?.replaced?.by);
  if (!marked.length) return 0;
  const ask = asker(sqlite, space), lost = new Set<string>();
  const rowOf = sqlite.query('SELECT superseded_by AS "by", superseded_at AS "at" FROM oracle_documents WHERE id = ? AND tenant_id = ?');
  const exists = sqlite.query('SELECT 1 FROM oracle_documents WHERE id = ? AND tenant_id = ?');
  const point = sqlite.query('UPDATE oracle_documents SET superseded_by = ? WHERE id = ? AND tenant_id = ?');
  for (const doc of marked) {
    const by = doc.head!.replaced!.by!, row = rowOf.get(doc.id, space) as { by: string | null; at: number | null } | null;
    if (!row || (row.by === null && row.at === null)) continue; // not marked (any more): a person's word in the database stands
    if (row.by !== null && (exists.get(row.by, space) || !namesOf(by, space).includes(row.by))) continue;
    const to = ask.there(by, doc.id);
    if (to) point.run(to, doc.id, space); else lost.add(doc.source_file);
  }
  return lost.size;
}
