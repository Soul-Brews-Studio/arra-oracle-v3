/** Did another space than the person's own write a note or a trace into this index? What an index run brought does not count. */
import type { Database } from 'bun:sqlite';
import { byIndexRun } from '@/indexer/index-copy.ts';

const OTHERS = "lower(COALESCE(tenant_id, 'default')) <> 'default'";

export function hasOtherSpaces(sqlite: Database): boolean {
  const rows = sqlite.query(`SELECT DISTINCT created_by FROM oracle_documents WHERE ${OTHERS}`).all() as Array<{ created_by: string | null }>;
  return !rows.every((row) => byIndexRun(row.created_by)) || sqlite.query(`SELECT 1 FROM trace_log WHERE ${OTHERS} LIMIT 1`).get() !== null;
}

/** Must the list of private spaces be written down (again)? Only when it differs from `seen`: to write takes the index for a moment, also from a long reading. */
export function listDiffers(seen: string | null, spaces: number, asSeen: () => void): boolean {
  if (!seen) return true;
  if (process.env.ORACLE_PRIVATE_SPACES === undefined) return false;
  if (seen.startsWith('0:')) return spaces > 0;
  try { asSeen(); return false; } catch { return true; }
}
