/**
 * The notes of the jobs one `ctx.host` has claimed, and the space each is in (#3436). A worker runs with no space and claims
 * jobs of every space; without this, `docText` looked for a named space's note in `default`, answered "gone", and the worker
 * completed the job with no vector. `host.indexing` writes this list, `host.indexing.docText` and `host.vector.addDocuments`
 * read it: for a claimed note they act in the note's own space.
 *
 * It is no way into another space for anybody else:
 *   - it belongs to one `ctx.host`, and counts only in the space the claim was made in: a request that uses a host kept from
 *     init has a space of its own, so it holds no claim;
 *   - a claim counts as long as the queue says so (`claimed`, with this claim's token): after `complete`, `fail` or a lease
 *     another worker took over, the note is out of reach again;
 *   - the note's row is read again at every use. In a private space now, moved to another space, or gone: the call throws, so
 *     the job fails and is claimed anew, and no text or vector goes anywhere.
 * The messages end up in the job's row and in logs: they name no space, no note and no text.
 */
import type { Database } from 'bun:sqlite';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { workSpace } from '@/middleware/server-work.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import type { ClaimedJob } from '@/indexer/jobs.ts';
import { PRIVATE_NOTE_JOB } from '@/indexer/jobs-claim.ts';
import { privateDocIds } from '@/indexer/private-docs.ts';
import type { HostIndexingRow } from './types.ts';

export const NOTE_PRIVATE = 'the note is in a private space: no text and no vector for the shared store';
export const NOTE_MOVED = 'the note is not in the space it was in when the job was claimed: nothing was read or written';
export const NOTE_GONE = 'the note went while its job was claimed: nothing was written';
export const NOTE_ELSEWHERE = 'the note is in another space, and this host holds no claim on its job';
/** No lease is longer (indexing.ts): what is older was never finished here. */
const KEEP_MS = 24 * 60 * 60_000;

/** The space of a note's row, in its one spelling; undefined when there is no row. */
export function noteSpace(sqlite: Database, docId: string): string | undefined {
  const row = sqlite.query('SELECT tenant_id FROM oracle_documents WHERE id = ?').get(docId) as { tenant_id: string | null } | null;
  return row ? canonicalSpaceId(row.tenant_id || 'default') : undefined;
}

/** Does any worker hold a job of this note now? */
export const noteIsClaimed = (sqlite: Database, docId: string): boolean =>
  sqlite.query("SELECT 1 FROM indexing_jobs WHERE doc_id = ? AND status = 'claimed'").get(docId) !== null;

/** The rows as a plugin may show them: a job of a private space's note keeps its place and its state, not the note's id or an error that may repeat it. */
export function withoutPrivateNotes(sqlite: Database, rows: HostIndexingRow[]): HostIndexingRow[] {
  const hidden = privateDocIds(sqlite, rows.map((row) => row.doc_id));
  return hidden.size === 0 ? rows : rows.map((row) => (hidden.has(row.doc_id) ? { ...row, doc_id: '(private)', error: row.error && PRIVATE_NOTE_JOB } : row));
}

export class ClaimedNotes {
  private readonly held = new Map<string, { docId: string; claimedAt: number; space: string | undefined; askedIn: string }>();

  hold(sqlite: Database, jobs: ClaimedJob[]): void {
    const old = Date.now() - KEEP_MS;
    for (const [id, claim] of this.held) if (claim.claimedAt < old) this.held.delete(id);
    for (const { id, docId, claimedAt } of jobs) this.held.set(id, { docId, claimedAt, space: noteSpace(sqlite, docId), askedIn: workSpace() });
  }

  release(jobId: string): void { this.held.delete(jobId); }

  /** The space to act in for this note, or undefined when no claim of this host covers it here. Throws when its job must fail. */
  spaceOf(sqlite: Database, docId: string): string | undefined {
    const here = workSpace();
    for (const [id, claim] of this.held) {
      if (claim.docId !== docId || claim.askedIn !== here) continue;
      const now = noteSpace(sqlite, docId);
      if (now === undefined) throw new Error(NOTE_GONE); // first: its jobs go with a note, and an id with no row and no claim would be written as `default`'s
      if (!sqlite.query("SELECT 1 FROM indexing_jobs WHERE id = ? AND status = 'claimed' AND claimed_at = ?").get(id, claim.claimedAt)) continue;
      if (isPrivateSpace(now)) throw new Error(NOTE_PRIVATE);
      if (now !== claim.space) throw new Error(NOTE_MOVED);
      return now;
    }
    return undefined;
  }

  /** The documents of one write, by the space each goes to; undefined = no claim, the caller's own. Throws before anything is written. */
  bySpace<T extends { id: string }>(sqlite: Database, docs: T[], noteOf: (id: string) => string): Map<string | undefined, T[]> {
    const out = new Map<string | undefined, T[]>();
    if (this.held.size === 0) return out.set(undefined, docs);
    for (const doc of docs) {
      const space = this.spaceOf(sqlite, doc.id) ?? this.spaceOf(sqlite, noteOf(doc.id));
      out.set(space, [...(out.get(space) ?? []), doc]);
    }
    return out;
  }
}
