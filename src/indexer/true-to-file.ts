/**
 * Does a row belong to the file it names? A caller can point an older row of his at a path (PUT /api/learn/:id), also at one with no
 * file yet; the note another space puts there later is not his for that. Nothing a caller can write is taken for an answer:
 *   - `index_hash` is made by an index run over the text, the path and the space of a row. It is made again here from the row as it is
 *     now: a row that was pointed elsewhere, or given other words, no longer has the hash it carries.
 *   - A tool's row that no run has read yet: the file has its text, or its id in the head.
 * A row from before the hashes, and one of a type with fields of its own, has only the second.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { saidAtMs } from '../content-types/said-at.ts';
import { ftsContentIn } from '../search/fts-lookup.ts';
import { isTextOf } from './file-evidence.ts';
import { indexHashOf } from './index-hash.ts';

interface Stored {
  index_hash: string | null; type: string; source_file: string; concepts: string; project: string | null; tenant_id: string | null; created_by: string | null;
  said_by: string | null; posted_by: string | null; said_at: number | string | null; room: string | null; updated_at: number;
}

/** An index run made this row of the file it names now. */
export function madeOfItsFile(sqlite: Database, id: string): boolean {
  const row = sqlite.query('SELECT index_hash, type, source_file, concepts, project, tenant_id, created_by, said_by, posted_by, said_at, room, updated_at FROM oracle_documents WHERE id = ?').get(id) as Stored | null;
  if (!row?.index_hash) return false;
  const texts = sqlite.query(ftsContentIn(1)).all(id) as Array<{ content: string | null }>;
  if (texts.length !== 1) return false;
  const same = { text: texts[0]!.content ?? '', concepts: row.concepts, type: row.type, sourceFile: row.source_file, project: row.project, tenantId: row.tenant_id ?? 'default',
    saidBy: row.said_by, postedBy: row.posted_by, saidAt: saidAtMs(row.said_at), room: row.room, ownFields: [] };
  // Not in the row: whether the writer's name and the time came out of the file.
  return [null, row.created_by].some((ingestedBy) => [null, row.updated_at].some((updatedAt) => indexHashOf({ ...same, ingestedBy, updatedAt }) === row.index_hash));
}

/** The one place that says a row proves its file: what the server itself notes about who wrote a file is to be asked here, first.
 * `places`: where a file may lie. With no file there, there is nothing the row could open. */
export function trueToFile(sqlite: Database, places: (file: string) => string[]): (row: { id: string; source_file: string }) => boolean {
  return (row) => {
    const there = places(row.source_file).filter((file) => fs.existsSync(file));
    if (!there.length || madeOfItsFile(sqlite, row.id)) return true;
    return there.every((file) => { try { return isTextOf(sqlite, file, [row.id]); } catch { return false; } });
  };
}
