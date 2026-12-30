/** What `notes move-private-files` still has to do on this database, as numbers: the plan of its dry run, and the vectors it could not remove. */
import type { Database } from 'bun:sqlite';
import { REPO_ROOT } from '@/config.ts';
import { vaultOf } from '@/vault/vault-of.ts';
import { removedVectors, vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { planMove } from './private-files.ts';
import { judgeFor } from './vector-clean.ts';
import { idsOf, leftInSqliteVec, type VectorFiles } from './vector-files.ts';

export interface PrivateLeft {
  /** Rows of other spaces that are copies of a private note, and private notes an older build stored in the default space. */
  copies: number;
  /** Files of private notes in a shared folder: to move, half moved, an exact old copy that came back, or in a vault repo that is not here. */
  files: number;
  /** Documents whose text a vector store still holds, or may hold: written down by the move, or found in a sqlite-vec file. The same move once more takes them out. */
  vectors: number;
  /** Left on purpose, because whose it is is not certain: a person looks (`--names`). */
  unsure: number;
  /** Rows and files under names of their own with some words of a private note: they may be a public page the note quotes. Open; a person looks. */
  quotes: number;
  /** Handoffs in a shared inbox from before this build: nothing says which space wrote them. Closed; a person looks. */
  handoffs: number;
}

/** `files`: the vector stores to look into. LanceDB is only read by the dry run and the move: opening it here would load its library into the server. */
export function countPrivateLeft(sqlite: Database, root = REPO_ROOT, files?: VectorFiles): PrivateLeft {
  const plan = planMove(sqlite, { root, vaultRoot: vaultOf(sqlite) });
  const inFiles = files?.sqliteVec.length ? idsOf(leftInSqliteVec(files.sqliteVec, judgeFor(sqlite, root))) : [];
  const removed = removedVectors(sqlite), all = files !== undefined && files.lance.length === 0;
  const down = vectorsToRemove(sqlite).filter((id) => !all || removed!.now(id) !== 'open'); // a note has that id again: with every file looked into, what is old in them is known
  const out = { copies: plan.rowsOnly.length, files: 0, vectors: new Set([...down, ...inFiles]).size, unsure: plan.alike.length + plan.distilled.unsure.length + plan.lostTraces.length, quotes: plan.quotes.length + plan.quotingFiles.length, handoffs: plan.handoffs.length };
  for (const c of plan.counts) { out.copies += c.copies; out.files += c.notes + c.traces + c.distilled + c.finish + c.same + c.vault + c.outside; out.unsure += c.unsure + c.missing + c.back - c.same + c.unread; }
  return out;
}
