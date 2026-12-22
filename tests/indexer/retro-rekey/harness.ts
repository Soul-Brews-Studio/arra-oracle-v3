/**
 * Shared set-up for the re-key tests: the retro-ids sandbox (temp data directory, own database, vaults under
 * <tmp>/vaults) plus helpers to put an OLD-shape row (retro_<basename>_<i>) in the database before a vault is read.
 * Nothing here touches the live data directory.
 */
import { createDatabase } from '@/db/index.ts';
import { BODY, sandbox, type Sandbox, vaultRetro, RETRO } from '@tests/indexer/retro-ids/harness.ts';

export { BODY, sandbox, vaultRetro, RETRO };
export type { Sandbox };

export const ONE = vaultRetro('Acme', 'one');
export const ONE_PROJECT = 'github.com/acme/one';
const KEY = (repo: string) => `retro_github.com/Acme/${repo}/${RETRO.replace(/\.md$/, '')}`;
/** The new-shape id of section `i` (and chunk `n`) of the retro in github.com/Acme/<repo>. */
export const newId = (repo: string, i: number, n?: number) => `${KEY(repo)}_${i}${n === undefined ? '' : `__chunk_${n}`}`;
/** The old-shape id: the file's basename and nothing else. */
export const oldId = (i: number, n?: number) => `retro_10.00_session_${i}${n === undefined ? '' : `__chunk_${n}`}`;

/** A section long enough that the chunker (800 characters) splits it into several chunks. */
export const LONG = (what: string) => `## ${what}\n${Array.from({ length: 5 }, (_, i) => `Paragraph ${i} of the ${what} section, written long enough to fill a chunk of the indexer.`.repeat(4)).join('\n\n')}\n`;

export interface OldRow { id: string; sourceFile?: string; project?: string | null; createdBy?: string | null; supersededBy?: string; supersededReason?: string; text?: string }

export function seedOld(sb: Sandbox, row: OldRow): void {
  const { sqlite } = createDatabase(sb.dbPath);
  try {
    sqlite.prepare(
      `INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, project, created_by, superseded_by, superseded_at, superseded_reason)
       VALUES (?, 'retro', ?, '[]', 1, 1, 1, ?, ?, ?, ?, ?)`,
    ).run(row.id, row.sourceFile ?? ONE, row.project === undefined ? ONE_PROJECT : row.project, row.createdBy === undefined ? 'indexer' : row.createdBy,
      row.supersededBy ?? null, row.supersededBy ? 5 : null, row.supersededReason ?? null);
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(row.id, row.text ?? `old text of ${row.id}`, '');
  } finally { sqlite.close(); }
}

export interface Mark { id: string; superseded_by: string | null; superseded_reason: string | null }

export function marks(sb: Sandbox): Record<string, Mark> {
  const { sqlite } = createDatabase(sb.dbPath);
  try {
    const rows = sqlite.prepare('SELECT id, superseded_by, superseded_reason FROM oracle_documents').all() as Mark[];
    return Object.fromEntries(rows.map((r) => [r.id, r]));
  } finally { sqlite.close(); }
}

/** Run scripts/retro-rekey.ts against a database file; returns its output and exit code. */
export async function runCli(dbPath: string, ...flags: Array<'--dry-run' | '--apply' | '--undo' | '--assume-reread'>): Promise<{ out: string; code: number }> {
  const proc = Bun.spawn(['bun', 'scripts/retro-rekey.ts', '--db', dbPath, ...flags], { env: { ...process.env }, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { out: out + err, code };
}
