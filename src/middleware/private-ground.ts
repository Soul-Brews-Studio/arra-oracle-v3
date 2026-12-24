/**
 * Whose ground a path lies in: the ψ/tenants/<id>/ of a private space, or a project of that name. One answer for every rule that
 * asks: it comes before any row, trace or order. `privateOwnersOf` judges a path as it is written, `groundReader` the place the
 * file really has too (a linked folder). A project counts by ANY segment of its name: closed on purpose, wider than an owner rule.
 */
import fs from 'node:fs';
import path from 'node:path';
import { realPlace } from '../util/state-file.ts';
import { privateSpaces } from './private-spaces.ts';
import { hostProjectsOfPath } from './tenant-project.ts';

/**
 * The tenant named by a ψ/tenants/<id>/ segment pair; else null. Dots are resolved and each segment is folded the way a
 * file system may fold a name: Unicode compatibility form, then case.
 */
export function tenantPathOwner(filePath: string): string | null {
  const parts = path.posix.normalize(filePath.replace(/[\\/]+/g, '/')).split('/').map((p) => p.normalize('NFKC').toLowerCase());
  const index = parts.findIndex((part, i) => part === 'tenants' && parts[i - 1] === 'ψ');
  return index >= 0 ? parts[index + 1] ?? null : null;
}

/** The private spaces whose folder or project the path names: all of them, so a project named after two is closed to both. */
export function privateOwnersOf(filePath: string, raw?: string): string[] {
  const folder = tenantPathOwner(filePath);
  return [...(folder && privateSpaces(raw).has(folder) ? [folder] : []), ...hostProjectsOfPath(filePath).flatMap((project) => { const parts = project.split('/'); return [...privateSpaces(raw)].filter((id) => parts.includes(id)); })];
}

const realOf = (p: string): string | null => { try { return realPlace(p); } catch { return null; } };
const below = (dir: string | null, file: string) => (dir && file.startsWith(dir + path.sep) ? path.relative(dir, file) : null);

/**
 * For many files, named from these roots: the private space whose ground each lies in, by its name or by its real place. A root's own
 * ψ is the server's shared one wherever a link puts it, so what is below it is judged from there and not by the root's own path.
 */
export function groundReader(roots: Array<string | null | undefined>): (file: string) => string | undefined {
  const bases = roots.flatMap((root) => (root ? [{ root, real: realOf(root), psi: realOf(path.join(root, 'ψ')) }] : [])), dirs = new Map<string, string | null>();
  const realDir = (dir: string) => { if (!dirs.has(dir)) dirs.set(dir, realOf(dir)); return dirs.get(dir)!; };
  return (file) => {
    const named = privateOwnersOf(file)[0];
    if (named) return named;
    for (const { root, real: base, psi } of bases) {
      const at = path.resolve(root, file), dir = realDir(path.dirname(at));
      if (!dir) continue;
      let real: string | null = path.join(dir, path.basename(at));
      try { if (fs.lstatSync(real).isSymbolicLink()) real = realOf(real); } catch { continue; } // not there
      if (!real) continue;
      const inPsi = below(psi, real);
      const owner = privateOwnersOf(inPsi !== null ? `ψ/${inPsi}` : below(base, real) ?? real)[0];
      if (owner) return owner;
    }
    return undefined;
  };
}
