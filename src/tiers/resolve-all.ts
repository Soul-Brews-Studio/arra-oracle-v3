import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tenantSql } from '@/middleware/tenant.ts';
import { parseFrontmatterString } from '@/indexer/frontmatter.ts';
import { resolveTier } from './resolve.ts';
import { mayOpen } from '@/util/state-file.ts';
import type { Tier } from './types.ts';

export interface ResolveMove { from: string; to: string; count: number }
/** `moves`: one entry per from→to pair, biggest first; `count` is rows. */
export interface ResolveReport { moves: ResolveMove[]; total: number; applied: boolean }

/** The first 4 KB of a note under the vault root, or undefined (no file, outside the root). */
export function fileHead(root: string, sourceFile: string): string | undefined {
  if (path.isAbsolute(sourceFile)) return undefined;
  const abs = path.resolve(root, sourceFile);
  const rel = path.relative(path.resolve(root), abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !mayOpen(abs)) return undefined;
  try {
    const fd = fs.openSync(abs, 'r');
    try {
      const buf = Buffer.alloc(4096);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      return buf.subarray(0, n).toString('utf-8');
    } finally { fs.closeSync(fd); }
  } catch { return undefined; }
}

/** The `tier:` line of that file, or undefined. */
const frontmatterHint = (root: string, sourceFile: string): string | undefined => parseFrontmatterString(fileHead(root, sourceFile) ?? '', ['tier']) ?? undefined;

const SLICE = 400;
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Re-run resolveTier over every document and report how many rows would change tier ("learning→inbox": 120).
 * Use it after switching a tier on or off or editing a `from` rule: that changes the rules, not the rows.
 * A note whose file says `tier:` keeps it (frontmatter and the override file win, as at index time); only files
 * for rows that would move are opened. dry_run:false writes the `tier` column only, in slices that yield to the
 * event loop; no file is touched.
 */
export async function resolveAll(
  sqlite: Database, tiers: readonly Tier[], opts: { overrides: Record<string, string>; vaultRoot: string; dryRun: boolean },
): Promise<ResolveReport> {
  const { clause, params } = tenantSql('d');
  const groups = sqlite.query(`SELECT d.source_file AS f, d.type AS t, d.tier AS tier, COUNT(*) AS n FROM oracle_documents d WHERE 1=1 ${clause} GROUP BY d.source_file, d.type, d.tier`)
    .all(...params) as Array<{ f: string; t: string; tier: string; n: number }>;

  const counts = new Map<string, ResolveMove>();
  const todo: Array<{ f: string; t: string; from: string; to: string }> = [];
  let total = 0;
  for (const g of groups) {
    let to = resolveTier({ sourceFile: g.f, type: g.t }, tiers, opts.overrides);
    if (to === g.tier) continue;
    const hint = frontmatterHint(opts.vaultRoot, g.f);
    if (hint) to = resolveTier({ frontmatterTier: hint, sourceFile: g.f, type: g.t }, tiers, opts.overrides);
    if (to === g.tier) continue;
    const pair = counts.get(`${g.tier}\u0000${to}`) ?? { from: g.tier, to, count: 0 };
    pair.count += g.n;
    counts.set(`${g.tier}\u0000${to}`, pair);
    total += g.n;
    todo.push({ f: g.f, t: g.t, from: g.tier, to });
  }
  const moves = [...counts.values()].sort((a, b) => b.count - a.count || a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  if (opts.dryRun) return { moves, total, applied: false };

  const upd = tenantSql('oracle_documents');
  const stmt = sqlite.prepare(`UPDATE oracle_documents SET archived_at = CASE WHEN tier = 'archive' THEN NULL ELSE archived_at END, tier = ? WHERE source_file = ? AND type = ? AND tier = ? ${upd.clause.replace(/oracle_documents\./g, '')}`);
  for (let i = 0; i < todo.length; i += SLICE) {
    sqlite.transaction(() => { for (const m of todo.slice(i, i + SLICE)) stmt.run(m.to, m.f, m.t, m.from, ...upd.params); })();
    await tick();
  }
  return { moves, total, applied: true };
}
