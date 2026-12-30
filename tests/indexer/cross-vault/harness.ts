/**
 * Shared set-up for the cross-vault duplicate tests: the retro-id sandbox (a temp data directory, its own
 * database, vaults under <tmp>/vaults) plus the same note copied into two vaults. Nothing here touches the live data directory.
 */
import { Database } from 'bun:sqlite';
import { sandbox, vaultRetro, type Sandbox } from '@tests/indexer/retro-ids/harness.ts';

export { sandbox, vaultRetro, type Sandbox };

/** One note: the same bytes in every vault that holds it (long enough to be marked: over 40 characters). */
export const NOTE = '## What happened\nThe same note was copied into a second vault, word for word, and is long enough to be a duplicate.\n';

/** A different note of the same length class. */
export const OTHER_NOTE = '## What happened\nA different note that shares only its heading with the first one, and is long enough to be kept.\n';

export interface Row { id: string; project: string | null; superseded_by: string | null; superseded_reason: string | null; superseded_at: number | null }

export function documents(sb: Sandbox, where = '1=1'): Row[] {
  const db = new Database(sb.dbPath, { readonly: true });
  try { return db.query(`SELECT id, project, superseded_by, superseded_reason, superseded_at FROM oracle_documents WHERE ${where} ORDER BY rowid`).all() as Row[]; } finally { db.close(); }
}

export function sql<T>(sb: Sandbox, query: string, ...params: Array<string | number>): T[] {
  const db = new Database(sb.dbPath, { readonly: true });
  try { return db.query(query).all(...params) as T[]; } finally { db.close(); }
}

/**
 * Write the note into vault Acme/one and index it; then write the same note into vault Acme/two under ANOTHER root and index
 * that root as an append. (Two copies under one root never both get indexed: the collectors skip a file whose text they
 * already read in the same run. A copy is only a copy to the database when it arrives in a later run or from another root.)
 */
export async function noteInTwoVaults(sb: Sandbox, note = NOTE): Promise<{ rootB: string }> {
  const rootB = `${sb.tmp}/vaults-b`;
  sb.write(sb.vaults, vaultRetro('Acme', 'one'), note);
  await sb.index(sb.vaults);
  sb.write(rootB, vaultRetro('Acme', 'two'), note);
  await sb.index(rootB, { append: true });
  return { rootB };
}

/** A learning note (ψ/memory/learnings) in a vault: the stored text is its whole body, so a test can choose its length. */
export const learningPath = (org: string, repo: string, name = 'note.md') => `github.com/${org}/${repo}/ψ/memory/learnings/${name}`;

/** Write the learning into Acme/one, index it, write the same bytes into Acme/two under another root and append-index that. */
export async function learningInTwoVaults(sb: Sandbox, body: string): Promise<void> {
  sb.write(sb.vaults, learningPath('Acme', 'one'), body);
  await sb.index(sb.vaults);
  sb.write(`${sb.tmp}/vaults-b`, learningPath('Acme', 'two'), body);
  await sb.index(`${sb.tmp}/vaults-b`, { append: true });
}

export const learningRows = (sb: Sandbox) => documents(sb, "type = 'learning'");
