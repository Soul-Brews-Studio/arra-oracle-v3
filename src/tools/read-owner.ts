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

export function tenantPathOwner(filePath: string): string | null {
  const parts = filePath.split(/[\\/]+/);
  const index = parts.findIndex((part, i) => part === 'tenants' && parts[i - 1] === 'ψ');
  return index >= 0 ? parts[index + 1] ?? null : null;
}

/** Canonical comparison key for a source_file spelling: slashes collapsed, dots resolved, case folded. */
function key(p: string): string {
  return path.posix.normalize(p.replace(/\/+/g, '/')).replace(/^\.\//, '').toLowerCase();
}

/** The source_file forms a real file can be indexed under: relative to the repo root, the ghq root and the vault. */
export function canonicalForms(real: string, roots: Array<string | null | undefined>): string[] {
  const forms: string[] = [];
  for (const root of roots) {
    if (!root) continue;
    let realRoot: string;
    try { realRoot = fs.realpathSync.native(root); } catch { continue; }
    const rel = path.relative(realRoot, real);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) forms.push(rel.split(path.sep).join('/'));
  }
  return forms;
}

/**
 * #3383: judge ownership of the real file a read resolved to, not of the string the caller typed. Looks up every
 * owner of the canonical forms (case-insensitive: macOS is). A non-canonical spelling fails closed: refused when ANY
 * other tenant or private space owns the file. A canonical spelling follows the same rule as fileOwnedElsewhere.
 */
export function resolvedFileOwnedElsewhere(
  sqlite: Database, input: string, real: string, roots: Array<string | null | undefined>, tenantId: string | undefined,
): boolean {
  const forms = canonicalForms(real, roots);
  if (!forms.length) return false;
  const owners = new Set<string>();
  const q = sqlite.prepare('SELECT DISTINCT tenant_id FROM oracle_documents WHERE source_file = ? COLLATE NOCASE');
  for (const f of forms) for (const r of q.all(f) as Array<{ tenant_id: string | null }>) owners.add(r.tenant_id ?? 'default');
  if (!owners.size) return false;
  const hidden = privateSpaces();
  const others = [...owners].filter((o) => (tenantId ? o !== tenantId : hidden.has(o)));
  if (!forms.includes(input)) return others.length > 0;
  if (tenantId) return !owners.has(tenantId);
  return [...owners].every((o) => hidden.has(o));
}

/** Do two spellings (relative or absolute under the repo root) name the same file? */
export function sameSourceFile(a: string, b: string, repoRoot: string): boolean {
  const rel = (p: string) => key(path.isAbsolute(p) ? path.relative(repoRoot, p) : p);
  return rel(a) === rel(b);
}
