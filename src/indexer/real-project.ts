/**
 * Which project a path REALLY sits in (#3388). A vault is named by where it is found ({host}/{org}/{repo}/ψ under the root),
 * but its ψ, or a directory inside it, can be a symlink into another project's vault, and a link can be committed to a repo.
 * A run for a space's own projects therefore judges each vault and each file by its real path as well as by its name.
 */
import fs from 'fs';
import path from 'path';

/** The root's own ψ, and anything else under the root that is in no project-first directory. Nobody's own. */
export const ROOT_PROJECT = '(root)';
const HOSTS = ['github.com', 'gitlab.com', 'bitbucket.org'];

/**
 * For one root: the project (`host/org/repo`, lower case) a path's real location is in, ROOT_PROJECT when it is under the
 * root but in no project, or null when it is outside the root or cannot be resolved. A hard link is not seen (it has no target).
 */
export function realProjectResolver(root: string): (target: string) => string | null {
  let realRoot: string | null | undefined;
  return (target) => {
    if (realRoot === undefined) { try { realRoot = fs.realpathSync(root); } catch { realRoot = null; } }
    if (realRoot === null) return null;
    let real: string;
    try { real = fs.realpathSync(target); } catch { return null; }
    const rel = path.relative(realRoot, real);
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return null;
    const [host, org, repo] = rel.split(path.sep);
    return host && org && repo && HOSTS.includes(host.toLowerCase()) ? `${host}/${org}/${repo}`.toLowerCase() : ROOT_PROJECT;
  };
}
