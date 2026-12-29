/**
 * Two lists that a server keeps beside its notes, to rank by names and dates: oracle_entity_links (a row for each name in each piece of a note) and
 * oracle_pointer_index (for each name, topic and day all pieces that have it). An arra of your own keeps neither. On 118,012 pieces they were half of its
 * database, and its answers are the same line for line without them (measured with `arra friend`, 2026-12-29).
 *
 * Said by cli/src/lib/name-arra.ts, which makes a process this arra and drops what the shell says of it. Where nothing is said, as in a server, both are kept.
 */
import type { Database } from 'bun:sqlite';

export const NO_SIDE_LISTS = { ARRA_SIDE_LISTS: 'none' } as const;
export const keepsSideLists = (): boolean => process.env.ARRA_SIDE_LISTS !== NO_SIDE_LISTS.ARRA_SIDE_LISTS;

/** Takes the rows out that an arra still has from before. The room they took is free inside the file until a VACUUM gives it back to the disk. */
export function dropSideLists(sqlite: Database): void {
  if (keepsSideLists()) return;
  for (const table of ['oracle_entity_links', 'oracle_pointer_index']) sqlite.run(`DELETE FROM ${table}`);
}
