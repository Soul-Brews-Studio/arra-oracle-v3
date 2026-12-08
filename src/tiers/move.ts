import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tenantSql } from '@/middleware/tenant.ts';
import { setFrontmatterTier } from './frontmatter-write.ts';
import { removeOverride, writeOverride } from './store.ts';
import type { Tier } from './types.ts';

export type MoveResult =
  | { ok: true; wrote: 'frontmatter' | 'override'; reindexed: number }
  | { ok: false; status: 400 | 404; error: string };

/**
 * The file we may edit for `sourceFile`, or null: it must sit lexically inside the vault root under a `ψ/` segment,
 * outside `ψ/learn/` (mined repos are never edited), be a regular, writable .md file and not itself a symlink.
 */
function editablePath(vaultRoot: string, sourceFile: string): string | null {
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

function writeAtomic(file: string, text: string): void {
  const mode = fs.statSync(file).mode;
  const tmp = `${file}.${process.pid}.tier.tmp`;
  fs.writeFileSync(tmp, text, { encoding: 'utf-8', mode });
  fs.renameSync(tmp, file);
}

/**
 * Move one note to a tier: `tier:` into its own frontmatter when the file is ours to edit, else an entry in
 * ψ/memory/tier-overrides.json. Then the rows of that file get the tier. There is no single-file indexer path
 * that covers every source (only ψ/learn and ψ/memory/learnings have one), and `tier` is the only column that
 * changed, so the rows are updated directly; the file now says the same thing, so a full reindex resolves to the
 * same value (tests/http/tiers/move.test.ts runs the real parser to prove it).
 */
export function moveDocument(sqlite: Database, input: { sourceFile: string; tier: string }, tiers: readonly Tier[], vaultRoot: string): MoveResult {
  if (!tiers.some((t) => t.key === input.tier)) return { ok: false, status: 400, error: `unknown tier "${input.tier}"` };
  const { clause, params } = tenantSql('d');
  const known = sqlite.query(`SELECT 1 FROM oracle_documents d WHERE d.source_file = ? ${clause} LIMIT 1`).get(input.sourceFile, ...params);
  if (!known) return { ok: false, status: 404, error: `no indexed document with source_file "${input.sourceFile}"` };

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
