/**
 * Whose file is it? Asked with the real file, for every row that names it: a row says who named a file, never whose the file is,
 * so an answer here does not depend on who wrote the row or when.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'bun:sqlite';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { hostProjectsOfPath } from '../middleware/tenant-project.ts';
import { canonicalForms, hardLinkOwners, sourceFileClaimedElsewhere, tenantPathOwner } from './read-owner.ts';

type Roots = Array<string | null | undefined>;

/** One comparison form of a path: slashes one way, dots resolved, Unicode compatibility form, lower case. */
const fold = (p: string) => path.posix.normalize(p.replace(/[\\/]+/g, '/')).replace(/^\.\//, '').normalize('NFKC').toLowerCase();
const realOf = (p: string): string | null => { try { return fs.realpathSync.native(p); } catch { return null; } };
const under = (dir: string | null, file: string) => !!dir && file.startsWith(dir + path.sep);

/** The space folders and host projects a form lies in: `ψ/tenants/<id>/`, `<host>/<owner>/<repo>/`. */
const inProjectOf = (form: string, ids: ReadonlySet<string>) =>
  hostProjectsOfPath(form).some((project) => project.toLowerCase().split('/').some((segment) => ids.has(segment)));

/**
 * True when a private space other than the caller owns the file: by its folder (`ψ/tenants/<id>/`, a project of that name), by a row of its
 * own on the file under any spelling, by a row whose file is really this one through a linked folder, or by a hard link. `real` is null when
 * there is no file on disk: then the path as written is judged. `roots[0]` is the server's own root: its own ψ is the default space's,
 * whatever repository it lies in.
 */
export function privateSpaceOwns(sqlite: Database, input: string, real: string | null, roots: Roots, caller: string | undefined): boolean {
  const ids = new Set([...privateSpaces()].filter((id) => id !== caller?.toLowerCase()));
  if (!ids.size) return false;
  const file = real ? realOf(real) ?? real : null;
  const forms = [...new Set([input, ...(file ? canonicalForms(file, roots, input) : [])])];
  if (forms.some((form) => ids.has(tenantPathOwner(form) ?? ''))) return true;
  const ownPsi = !!file && !!roots[0] && under(realOf(path.join(roots[0], 'ψ')), file);
  if (!ownPsi && forms.some((form) => inProjectOf(form, ids))) return true;

  const names = new Set(forms.map(fold));
  const base = file ? path.posix.basename(fold(file)) : null;
  const rows = sqlite.prepare(`SELECT DISTINCT source_file FROM oracle_documents WHERE lower(tenant_id) IN (${[...ids].map(() => '?').join(',')})`)
    .all(...ids) as Array<{ source_file: string }>;
  for (const { source_file } of rows) {
    const name = fold(source_file);
    if (names.has(name)) return true;
    // the same file under a linked folder's name: only a row with the same file name is looked up on disk
    if (file && path.posix.basename(name) === base && roots.some((root) => !!root && realOf(path.resolve(root, source_file)) === file)) return true;
  }
  return !!file && [...hardLinkOwners(sqlite, file, roots)].some((owner) => ids.has(owner));
}

/**
 * May `tenantId` not change this file? True when another space has a row on it or it lies in another space's folder. A file in the
 * caller's own folder stays the caller's, whoever else names it.
 */
export function fileOfAnotherSpace(sqlite: Database, sourceFile: string, real: string | null, roots: Roots, tenantId: string): boolean {
  if (privateSpaceOwns(sqlite, sourceFile, real, roots, tenantId)) return true;
  const own = tenantId.toLowerCase();
  const forms = real ? canonicalForms(real, roots) : [sourceFile];
  const ownFolder = forms.some((form) => tenantPathOwner(form) === own) || (privateSpaces().has(own) && forms.some((form) => inProjectOf(form, new Set([own]))));
  return !ownFolder && sourceFileClaimedElsewhere(sqlite, sourceFile, real, roots, tenantId);
}
