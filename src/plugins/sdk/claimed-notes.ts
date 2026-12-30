/**
 * The notes of the jobs one `ctx.host` has claimed, and the space each is in (#3436). A worker runs with no space and claims
 * jobs of every space; without this, `docText` looked for a named space's note in `default`, answered "gone", and the worker
 * completed the job with no vector. `host.indexing` writes this list, `host.indexing.docText` and `host.vector.addDocuments`
 * read it: for a claimed note they act in the note's own space.
 *
 * It is no way into another space for anybody else:
 *   - it belongs to one `ctx.host`, and counts only for work with no request's space, at the claim AND at the use: a request that
 *     names a space sees that space only, also when it claims by itself or uses a host kept from init. (A request with no space
 *     header is not told apart from the worker.);
 *   - a claim counts as long as the queue says so (`claimed`, with this claim's token): after `complete`, `fail` or a lease
 *     another worker took over, the note is out of reach again;
 *   - the note's row is read again at every use. In a private space now, moved to another space, or gone: the call throws, so
 *     the job fails and is claimed anew, and no text or vector goes anywhere. A vector write asks once more right at the write
 *     (`stillIn`) and once after it (`leftIn`), because the note can go while the store embeds, waits for its lock or writes.
 * The messages end up in the job's row and in logs: they name no space, no note and no text.
 */
import type { Database } from 'bun:sqlite';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { workSpace } from '@/middleware/server-work.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import type { ClaimedJob } from '@/indexer/jobs.ts';
import { GONE_NOTE_JOB, PRIVATE_NOTE_JOB } from '@/indexer/jobs-claim.ts';
import { noteIdsOf, privateDocIds, rowlessIds } from '@/indexer/private-docs.ts';
import { ftsContentIn } from '@/search/fts-lookup.ts';
import type { HostIndexingRow } from './types.ts';

export const NOTE_PRIVATE = 'the note is in a private space: no text and no vector for the shared store';
export const NOTE_MOVED = 'the note is not in the space it was in when the job was claimed: no text is given and no vector is kept';
export const NOTE_GONE = 'the note went while its job was claimed: no vector is kept';
export const NOTE_ELSEWHERE = 'the note is in another space, and this host holds no claim on its job';
export const NOTE_LOST = 'the claim on the note ended before the write: nothing was written';

/** The space of a note's row, in its one spelling; undefined when there is no row. */
export function noteSpace(sqlite: Database, docId: string): string | undefined {
  const row = sqlite.query('SELECT tenant_id FROM oracle_documents WHERE id = ?').get(docId) as { tenant_id: string | null } | null;
  return row ? canonicalSpaceId(row.tenant_id || 'default') : undefined;
}

/**
 * A deleted note whose row stays (`DELETE /api/learn/:id`): marked with no successor, or superseded and without text. A superseded note
 * that keeps its text is not deleted. The same question as `isDeletedNote` in src/search/successor.ts, which replaces this one when it is here.
 */
export function noteDeleted(sqlite: Database, docId: string): boolean {
  const row = sqlite.query('SELECT superseded_by AS "by", superseded_at AS "at" FROM oracle_documents WHERE id = ?').get(docId) as { by: string | null; at: unknown } | null;
  if (!row) return false;
  if (row.by == null) return row.at != null;
  try { return sqlite.query(ftsContentIn(1)).all(docId).length === 0; } catch { return false; } // no text index says nothing
}

/** Does any worker hold a job of this note now? */
export const noteIsClaimed = (sqlite: Database, docId: string): boolean =>
  sqlite.query("SELECT 1 FROM indexing_jobs WHERE doc_id = ? AND status = 'claimed'").get(docId) !== null;

/** The rows as a plugin may show them: a job of a private space's note keeps its place and its state, not the note's id or an error that may repeat it. The same for a note with no row, while any space is private. */
export function withoutPrivateNotes(sqlite: Database, rows: HostIndexingRow[]): HostIndexingRow[] {
  const ids = rows.map((row) => row.doc_id), hidden = privateDocIds(sqlite, ids), gone = rowlessIds(sqlite, ids);
  return rows.map((row) => {
    if (hidden.has(row.doc_id)) return { ...row, doc_id: '(private)', error: row.error && PRIVATE_NOTE_JOB };
    return gone.has(row.doc_id) ? { ...row, doc_id: '(gone)', error: row.error && GONE_NOTE_JOB } : row;
  });
}

type Claim = { docId: string; claimedAt: number; space: string | undefined; askedIn: string };

export class ClaimedNotes {
  private readonly held = new Map<string, Claim>();

  hold(sqlite: Database, jobs: ClaimedJob[]): void {
    for (const { id, docId, claimedAt } of jobs) this.held.set(id, { docId, claimedAt, space: noteSpace(sqlite, docId), askedIn: workSpace() });
  }

  /** The job is finished. A late call with the token of an earlier claim leaves the one held now. */
  release(jobId: string, claimedAt?: number): void {
    if (claimedAt === undefined || this.held.get(jobId)?.claimedAt === claimedAt) this.held.delete(jobId);
  }

  get size(): number { return this.held.size; }

  /** This host claimed a job of the note inside a request that names a space: it knows the id, so it is told that the note is not that space's. */
  claimedInside(docId: string, here = workSpace()): boolean {
    return here !== '' && [...this.held.values()].some((claim) => claim.docId === docId && claim.askedIn === here);
  }

  /** The space to act in for this note, or undefined when no claim of this host covers it here. Throws when its job must fail. */
  spaceOf(sqlite: Database, docId: string, here = workSpace()): string | undefined {
    if (here !== '') return undefined;
    for (const [id, claim] of this.held) {
      if (claim.docId !== docId || claim.askedIn !== '') continue;
      const problem = problemOf(noteSpace(sqlite, docId), claim.space, noteDeleted(sqlite, docId)); // before the job: a note's jobs go with it, and an id with no row and no claim would be written as `default`'s
      if (problem === NOTE_GONE) throw new Error(problem);
      if (!sqlite.query("SELECT 1 FROM indexing_jobs WHERE id = ? AND status = 'claimed' AND claimed_at = ?").get(id, claim.claimedAt)) continue;
      if (problem) throw new Error(problem);
      return claim.space;
    }
    return undefined;
  }

  /** The documents of one write, by the space each goes to; undefined = no claim, the caller's own. Throws before anything is written. */
  bySpace<T extends { id: string }>(sqlite: Database, docs: T[]): Map<string | undefined, T[]> {
    const out = new Map<string | undefined, T[]>();
    if (this.held.size === 0) return out.set(undefined, docs);
    for (const doc of docs) {
      const space = this.partOf(sqlite, doc.id, workSpace())?.space;
      out.set(space, [...(out.get(space) ?? []), doc]);
    }
    return out;
  }

  /** Right before the write: throws unless every id is still a claimed note of `space`, or a part of one; says which note each id is of. Reads only and never waits, so a store can ask inside its transaction. */
  stillIn(sqlite: Database, ids: string[], space: string, askedIn: string): Map<string, string> {
    return new Map(ids.map((id) => {
      const part = this.partOf(sqlite, id, askedIn);
      if (part?.space !== space) throw new Error(NOTE_LOST);
      return [id, part.note];
    }));
  }

  /** The claimed note an id is or is a part of: an id with a row of its own is that note and no other's part. */
  private partOf(sqlite: Database, id: string, here: string): { note: string; space: string } | undefined {
    for (const one of noteIdsOf(id)) {
      const space = this.spaceOf(sqlite, one, here);
      if (space !== undefined) return { note: one, space };
      if (noteSpace(sqlite, one) !== undefined) return undefined;
    }
    return undefined;
  }
}

const problemOf = (now: string | undefined, space: string | undefined, deleted: boolean): string | undefined =>
  now === undefined || deleted ? NOTE_GONE : isPrivateSpace(now) ? NOTE_PRIVATE : now !== space ? NOTE_MOVED : undefined;

/** After the write: the ids whose note went, moved or became private while the store wrote, and why. Their vectors must go again. `claimed`: the note of each id, from `stillIn`. With no claim an id may have no note at all (`memory:<id>`), so "gone" and "deleted" are no reason then. */
export function leftIn(sqlite: Database, ids: string[], space: string, claimed?: Map<string, string>): { ids: string[]; why: string } | undefined {
  const bad = ids.flatMap((id) => {
    const note = claimed ? claimed.get(id) ?? id : noteIdsOf(id).find((one) => noteSpace(sqlite, one) !== undefined);
    if (note === undefined) return [];
    const why = problemOf(noteSpace(sqlite, note), space, claimed !== undefined && noteDeleted(sqlite, note));
    return why ? [{ id, why }] : [];
  });
  return bad.length ? { ids: bad.map(({ id }) => id), why: bad[0].why } : undefined;
}
