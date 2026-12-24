import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { activeTenantId, tenantSql } from '@/middleware/tenant.ts';
import { copyOfOtherSpace } from '@/tools/read-owner.ts';
import { fileOfAnotherSpace } from '@/tools/file-owner.ts';
import { realLocation } from '@/util/dir-inside.ts';
import { getVaultPsiRoot } from '@/vault/discovery.ts';
import { setFrontmatterTier } from './frontmatter-write.ts';
import { removeOverride, writeOverride } from './store.ts';
import type { Tier } from './types.ts';
import { openRows } from '@/indexer/closed-notes.ts';

export type MoveResult =
  | { ok: true; wrote: 'frontmatter' | 'override'; reindexed: number }
  | { ok: false; status: 400 | 404; error: string };

/**
 * The file we may edit for `sourceFile`, or null: it must sit lexically inside the vault root under a `ψ/` segment,
 * outside `ψ/learn/` (mined repos are never edited), be a regular, writable .md file and not itself a symlink.
 */
export function editablePath(vaultRoot: string, sourceFile: string): string | null {
  const normalized = sourceFile.replace(/\\/g, '/');
  if (path.isAbsolute(normalized) || !normalized.split('/').includes('ψ') || /(^|\/)ψ\/learn\//.test(normalized)) return null;
  const abs = path.resolve(vaultRoot, normalized);
  const rel = path.relative(path.resolve(vaultRoot), abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !/\.md$/i.test(abs)) return null;
  try {
    if (!fs.lstatSync(abs).isFile()) return null;
    fs.accessSync(abs, fs.constants.W_OK);
    return abs;
  } catch { return null; }
}

/** A line in the head, and the note is as old as it was: that a page is older than somebody's note says that it was not made of it (note-and-row.ts). */
export function writeAtomic(file: string, text: string): void {
  const { mode, atime, mtime } = fs.statSync(file);
  const tmp = `${file}.${process.pid}.tier.tmp`;
  fs.writeFileSync(tmp, text, { encoding: 'utf-8', mode });
  fs.utimesSync(tmp, atime, mtime);
  fs.renameSync(tmp, file);
}

const unknownFile = (sourceFile: string): MoveResult & { ok: false } =>
  ({ ok: false, status: 404, error: `this space has no note of its own to move at source_file "${sourceFile}"` });

/** The answer when the caller's space may not move this file, else null: it has no row on it, or the file is another space's (the same answer). */
export function moveRefusal(sqlite: Database, sourceFile: string, vaultRoot: string): (MoveResult & { ok: false }) | null {
  const { clause, params } = tenantSql('d');
  if (!sqlite.query(`SELECT 1 FROM oracle_documents d WHERE d.source_file = ? ${clause}${openRows(sqlite)} LIMIT 1`).get(sourceFile, ...params)) return unknownFile(sourceFile);
  let vault: string | null = null;
  try { const v = getVaultPsiRoot(); vault = 'path' in v ? v.path : null; } catch { /* no vault */ }
  const real = realLocation(path.resolve(vaultRoot, sourceFile.replace(/\\/g, '/')));
  const roots = [vaultRoot, process.env.GHQ_ROOT, vault], me = activeTenantId();
  // A row says that the caller indexed the file, not that it wrote it: an old index run left copies of other spaces' notes.
  const theirs = fileOfAnotherSpace(sqlite, sourceFile, real, roots, me) || (!!real && copyOfOtherSpace(sqlite, sourceFile, real, roots, me));
  return theirs ? unknownFile(sourceFile) : null;
}

/**
 * Move one note to a tier: `tier:` into its own frontmatter when the file is ours to edit, else an entry in
 * the space's tier-overrides.json. Then the rows of that file get the tier. There is no single-file indexer path
 * that covers every source (only ψ/learn and ψ/memory/learnings have one), and `tier` is the only column that
 * changed, so the rows are updated directly; the file now says the same thing, so a full reindex resolves to the
 * same value (tests/http/tiers/move.test.ts runs the real parser to prove it).
 */
export function moveDocument(sqlite: Database, input: { sourceFile: string; tier: string }, tiers: readonly Tier[], vaultRoot: string): MoveResult {
  if (!tiers.some((t) => t.key === input.tier)) return { ok: false, status: 400, error: `unknown tier "${input.tier}"` };
  const refused = moveRefusal(sqlite, input.sourceFile, vaultRoot);
  if (refused) return refused;

  let wrote: 'frontmatter' | 'override' = 'override';
  const file = editablePath(vaultRoot, input.sourceFile);
  const edited = file ? setFrontmatterTier(fs.readFileSync(file, 'utf-8'), input.tier) : null;
  if (file && edited !== null) {
    writeAtomic(file, edited);
    removeOverride(vaultRoot, input.sourceFile);
    wrote = 'frontmatter';
  } else {
    writeOverride(vaultRoot, input.sourceFile, input.tier);
  }

  const upd = tenantSql('oracle_documents');
  // Into archive: remember the tier it leaves and when. Out of archive: archived_at clears (previous_tier stays as the last archive's).
  // SQLite reads the OLD row on the right of every SET, so `tier` below is still the tier it is leaving.
  const info = sqlite.query(`UPDATE oracle_documents SET
      previous_tier = CASE WHEN ?1 = 'archive' AND tier != 'archive' THEN tier ELSE previous_tier END,
      archived_at = CASE WHEN ?1 = 'archive' THEN COALESCE(archived_at, ?3) ELSE NULL END,
      tier = ?1
    WHERE source_file = ?2 ${upd.clause.replace(/oracle_documents\./g, '').replace('?', '?4')}`).run(input.tier, input.sourceFile, Date.now(), ...upd.params);
  return { ok: true, wrote, reindexed: Number(info.changes) };
}
