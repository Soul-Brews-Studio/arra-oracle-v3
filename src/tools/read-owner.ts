import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'bun:sqlite';
import { privateSpaces } from '../middleware/private-spaces.ts';

/**
 * #3383: a read by path (`file=`) must not return a file only another tenant indexed. A file with no row stays
 * readable; so does one the caller owns a row for. Under all-spaces (tenantId undefined) the per-tenant check is
 * skipped, but a file owned only by private spaces is still refused.
 */
export function fileOwnedElsewhere(sqlite: Database, sourceFile: string, tenantId: string | undefined): boolean {
  const owners = (sqlite.prepare('SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ?')
    .all(sourceFile) as Array<{ tenant_id: string | null }>).map((r) => r.tenant_id ?? 'default');
  if (!owners.length) return false;
  if (tenantId) return !owners.includes(tenantId);
  const hidden = privateSpaces();
  return owners.every((o) => hidden.has(o));
}

/** The tenant named by a ψ/tenants/<id>/ segment pair, after dots are resolved and case is folded; else null. */
export function tenantPathOwner(filePath: string): string | null {
  const parts = path.posix.normalize(filePath.replace(/[\\/]+/g, '/')).split('/').map((p) => p.toLowerCase());
  const index = parts.findIndex((part, i) => part === 'tenants' && parts[i - 1] === 'ψ');
  return index >= 0 ? parts[index + 1] ?? null : null;
}

/** Canonical comparison key for a source_file spelling: slashes collapsed, dots resolved, case folded. */
function key(p: string): string {
  return spelling(p).toLowerCase();
}

/** A spelling with slashes collapsed and dots resolved, case kept. */
function spelling(p: string): string {
  return path.posix.normalize(p.replace(/\/+/g, '/')).replace(/^\.\//, '');
}

const inside = (rel: string) => rel && !rel.startsWith('..') && !path.isAbsolute(rel);

/**
 * The source_file forms a file can be indexed under: relative to the repo root, the ghq root and the vault, as the
 * REAL file (realpath) and as the LEXICAL spelling (a symlinked ψ is indexed under the repo spelling), plus the
 * normalised input itself, and the real file's path under the root's resolved ψ.
 */
export function canonicalForms(real: string, roots: Array<string | null | undefined>, input?: string): string[] {
  const forms: string[] = [];
  const add = (rel: string) => { if (inside(rel)) forms.push(rel.split(path.sep).join('/')); };
  for (const root of roots) {
    if (!root) continue;
    try { add(path.relative(fs.realpathSync.native(root), real)); } catch { /* root missing */ }
    // The indexer's own spelling of the REAL file: ψ-relative under this root's (resolved) ψ. Covers Ψ, intermediate
    // symlinks and alias files, which no spelling of the input can (NOCASE folds ASCII only).
    try { const psi = fs.realpathSync.native(path.join(root, 'ψ')); const rel = path.relative(psi, real); if (inside(rel)) add(path.join('ψ', rel)); } catch { /* no ψ */ }
    if (input) add(path.relative(path.resolve(root), path.resolve(root, input)));
  }
  if (input && !path.isAbsolute(input)) forms.push(spelling(input));
  return [...new Set(forms)];
}

/**
 * #3383: judge ownership of the real file a read resolved to, not of the string the caller typed. Looks up every
 * owner of the canonical forms (case-insensitive: macOS is). A non-canonical spelling fails closed: refused when ANY
 * other tenant or private space owns the file. A canonical spelling follows the same rule as fileOwnedElsewhere.
 */
export function resolvedFileOwnedElsewhere(
  sqlite: Database, input: string, real: string, roots: Array<string | null | undefined>, tenantId: string | undefined,
): boolean {
  const forms = canonicalForms(real, roots, input);
  if (!forms.length) return false;
  const dirOwner = tenantId ? forms.map(tenantPathOwner).find(Boolean) : null;
  if (tenantId && dirOwner && dirOwner !== tenantId.toLowerCase()) return true;
  const owners = new Set<string>();
  const q = sqlite.prepare('SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ? COLLATE NOCASE');
  for (const f of forms) for (const r of q.all(f) as Array<{ tenant_id: string | null }>) owners.add(r.tenant_id ?? 'default');
  if (!owners.size) return false;
  const hidden = privateSpaces();
  const others = [...owners].filter((o) => (tenantId ? o !== tenantId : hidden.has(o)));
  const mine = spelling(input);
  // Canonical = literally how a row was indexed (case-exact: realpath keeps the caller's case on macOS, so it
  // cannot tell 'x.md' from 'X.md'). Dots and doubled slashes are normalised away first.
  const canonical = !!sqlite.prepare('SELECT 1 FROM oracle_documents WHERE source_file = ? LIMIT 1').get(mine);
  if (!canonical) return others.length > 0;
  if (tenantId) return !owners.has(tenantId);
  return [...owners].every((o) => hidden.has(o));
}

/** Do two spellings (relative or absolute under the repo root) name the same file? */
export function sameSourceFile(a: string, b: string, repoRoot: string): boolean {
  const rel = (p: string) => key(path.isAbsolute(p) ? path.relative(repoRoot, p) : p);
  return rel(a) === rel(b);
}
