/**
 * The one question every index walk and every single-file run asks before it reads (#3388): may this run read this path?
 *
 * 1. It really lies in its vault. The vault of a path is the first ψ below the root the run was started for; the path's real
 *    location must be inside that ψ's real location, from the directory a walk starts at on. The root's own ψ may itself be a
 *    link: it is what the run was pointed at. A project's ψ ({host}/{org}/{repo}/ψ) must still be named {host}/{org}/{repo}/ψ
 *    where it really is: its own directory, its place in a vault repo (`vault migrate --symlink`), or its checkout elsewhere.
 *    ORACLE_INDEX_FOLLOW_LINKS_OUT=1 turns this half off.
 * 2. It is not in another space's own folder (ψ/tenants/<id>/), known as private or not, nor in a private space's project, unless the run is
 *    that space's own. Judged by name and by real location; no flag turns it off.
 *
 * Hard links are not seen (they have no target). A path that cannot be resolved is not read.
 */
import path from 'path';
import { privateSpaceOfProject, privateSpaces } from '../middleware/private-spaces.ts';
import { privateOwnersOf } from '../middleware/private-ground.ts';
import { hostProjectsOfPath } from '../middleware/tenant-project.ts';
import { activeTenantId } from '../middleware/tenant.ts';
import type { IndexerConfig } from '../types.ts';
import { realPlace } from '../util/state-file.ts';

export interface VaultScope {
  /** May the run read this file, or walk this directory? A path refused by either half is added to `skipped`. */
  reads(target: string): boolean;
  /** The paths left out so far, each once. */
  skipped: Set<string>;
}

const PSI = 'ψ';
/** One spelling for a name, as a disk that ignores case and Unicode form (NFC, NFD) sees it. Every comparison of names below uses it. */
const fold = (name: string) => name.normalize('NFC').toLowerCase();
const isPsi = (segment: string) => fold(segment) === PSI;
const realOf = (p: string): string | null => { try { return realPlace(p); } catch { return null; } };
const within = (child: string, parent: string) => child === parent || child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep);
const spelling = (segments: string[]) => fold(segments.join('/'));

const followLinksOut = () => ['1', 'true', 'on', 'yes'].includes((process.env.ORACLE_INDEX_FOLLOW_LINKS_OUT ?? '').trim().toLowerCase());

/** True when an absolute path is in the ψ/tenants/<id> of a space other than `space` (folded), or in the vault ({host}/{org}/{repo}/ψ) of a private one. */
function inOtherSpace(absolute: string, space: string): boolean {
  const privateList = fold(process.env.ORACLE_PRIVATE_SPACES ?? '');
  const segments = fold(absolute).split(path.sep);
  return segments.some((segment, i) => {
    if (segment !== PSI) return false;
    const owners = hostProjectsOfPath(segments.slice(Math.max(0, i - 3), i).join('/')).map((project) => privateSpaceOfProject(project, privateList));
    if (segments[i + 1] === 'tenants' && segments[i + 2]) owners.push(segments[i + 2]!);
    return owners.some((owner) => owner !== undefined && owner !== space);
  });
}

/** True when any {host}/{org}/{repo} in an absolute path belongs to a private space other than `space` (folded). */
function inOtherPrivateProject(absolute: string, space: string): boolean {
  const privateList = fold(process.env.ORACLE_PRIVATE_SPACES ?? '');
  return privateOwnersOf(fold(absolute), privateList).some((owner) => owner !== space);
}

export function vaultScope(root: string): VaultScope {
  const base = path.resolve(root);
  const vaults = new Map<string, string | null>();
  const skipped = new Set<string>();
  const realBase = realOf(base);

  /** The real location the path (its segments below the root) must be inside, or null when its ψ is not in its own place. */
  function vaultOf(segments: string[]): string | null {
    const at = segments.findIndex(isPsi);
    const name = segments.slice(0, at + 1); // [] when no ψ is in the path: the root itself is the vault
    const key = name.join('/');
    const known = vaults.get(key);
    if (known !== undefined) return known;
    let real = realOf(path.join(base, ...name));
    if (real !== null && at > 0) {
      const place = real.split(path.sep).slice(-name.length);
      // A shorter name than host/org/repo/ψ says too little about whose it is: that one must be under the root as well.
      const placed = at >= 3 || (realBase !== null && within(real, realBase));
      if (!placed || spelling(place) !== spelling(name)) real = null;
    }
    vaults.set(key, real);
    return real;
  }

  function allowed(target: string, real: string): boolean {
    const space = fold(activeTenantId().trim());
    if (inOtherSpace(target, space) || inOtherSpace(real, space)) return false;
    // Outside the root a link chose the place, so any project on the way counts, not only the one that holds the ψ.
    if (privateSpaces().size > 0 && (realBase === null || !within(real, realBase)) && inOtherPrivateProject(real, space)) return false;
    if (followLinksOut()) return true;
    const rel = path.relative(base, target);
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return false;
    const vault = vaultOf(rel.split(path.sep).filter(Boolean));
    return vault !== null && within(real, vault);
  }

  return {
    skipped,
    reads(target) {
      const absolute = path.resolve(target);
      const real = realOf(absolute);
      if (real === null) return false;
      if (allowed(absolute, real)) return true;
      skipped.add(absolute);
      return false;
    },
  };
}

const ofRun = new WeakMap<IndexerConfig, VaultScope>();

/** The scope of one run: every collector that gets the run's config shares it, so a path left out is counted once. */
export function runScope(config: IndexerConfig): VaultScope {
  let scope = ofRun.get(config);
  if (!scope) ofRun.set(config, scope = vaultScope(config.repoRoot));
  return scope;
}

const PROJECT_VAULT = /^(?:github\.com|gitlab\.com|bitbucket\.org)\/[^/]+\/[^/]+\/ψ\//;

/** The project vaults ({host}/{org}/{repo}/ψ/, as a stored source path starts) this run left something out of. */
export function leftOutVaults(config: IndexerConfig): Set<string> {
  const vaults = new Set<string>();
  for (const target of runScope(config).skipped) {
    const vault = `${path.relative(path.resolve(config.repoRoot), target).split(path.sep).join('/')}/`.match(PROJECT_VAULT);
    if (vault) vaults.add(vault[0]);
  }
  return vaults;
}

export function logSkipped(config: IndexerConfig): void {
  const { size } = runScope(config).skipped;
  if (size > 0) console.log(`Skipped ${size} path(s) that are not in the vault this run was started for`);
}
