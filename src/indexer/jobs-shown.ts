/**
 * Which rows of the job list belong to the space asked for. `indexing_jobs` has no space, so the notes a job can belong to are looked at: an id with a
 * row of its own IS that note; one without is judged by every note it can be a part of (`noteIdsOf`), and all of them must be of that space. A private
 * space's job is left out, and so is one that nobody can say whose it is: its note is gone, or its id is a strange one (`strangeId`).
 */
import type { Database } from 'bun:sqlite';
import { closedAmong } from './closed-notes.ts';
import { noteIdsOf, privateIdsLower, strangeId } from './private-docs.ts';

/** Undefined: no space is asked for, so nothing has to be looked up. */
export function jobFilter(conn: Database, asked?: string): ((docId: string) => boolean) | undefined {
  if (!asked) return undefined;
  const space = asked.toLowerCase();
  if (privateIdsLower().includes(space)) return () => false;
  const ownersOf = conn.query<{ tenant: string }, [string]>('SELECT lower(tenant_id) AS tenant FROM oracle_documents WHERE id = ?');
  return (docId) => {
    if (closedAmong(conn, [docId]).size > 0) return false; // it may be a private note's
    const own = ownersOf.all(docId);
    const owners = own.length || strangeId(docId) ? own : noteIdsOf(docId).flatMap((id) => ownersOf.all(id));
    return owners.length > 0 && owners.every((row) => row.tenant === space);
  };
}
