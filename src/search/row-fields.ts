/**
 * What a hit takes from its document row after it is found (#3433): said_by, posted_by, said_at and room (a field with
 * no value is left out), and the concepts of a hit only the vector side found. Changes no hit's presence or order.
 */
import { parseConcepts } from './query.ts';

type Prepared = { prepare: (query: string) => { all: (...args: any[]) => unknown[] } };

interface Row {
  id: string;
  concepts: string | null;
  said_by: string | null;
  posted_by: string | null;
  /** Epoch ms, or the text `YYYY-MM-DD` for a date with no time. */
  said_at: number | string | null;
  room: string | null;
}

const CHUNK = 500;

export function attachRowFields(sqlite: Prepared, results: Array<Record<string, unknown>>): void {
  const ids = results.map((r) => r.id).filter((id): id is string => typeof id === 'string');
  const rows = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const found = sqlite.prepare(`SELECT id, concepts, said_by, posted_by, said_at, room FROM oracle_documents
      WHERE id IN (${slice.map(() => '?').join(',')})`).all(...slice) as Row[];
    for (const row of found) rows.set(row.id, row);
  }
  for (const result of results) {
    const row = rows.get(result.id as string);
    if (!row) continue;
    if (row.said_by) result.said_by = row.said_by;
    if (row.posted_by) result.posted_by = row.posted_by;
    if (row.said_at !== null && row.said_at !== '') {
      result.said_at = typeof row.said_at === 'number' ? new Date(row.said_at).toISOString() : row.said_at;
    }
    if (row.room) result.room = row.room;
    if (result.source === 'vector') result.concepts = parseConcepts(row.concepts);
  }
}
