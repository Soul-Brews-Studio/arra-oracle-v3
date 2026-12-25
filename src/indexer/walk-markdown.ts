/**
 * The markdown walker every collector uses: which files under a vault are its OWN knowledge (#3353).
 * Split out of collectors.ts (250-line ratchet).
 */
import fs from 'fs';
import path from 'path';
import { realPlace } from '../util/state-file.ts';
import { vaultScope, type VaultScope } from './vault-scope.ts';

function skippableFsError(err: unknown): boolean {
  const code = err && typeof err === 'object' && 'code' in err
    ? (err as NodeJS.ErrnoException).code
    : undefined;
  // ELOOP: a symlink that points at itself (neo's vault has one deep in an origin chain) crashed the
  // whole import; ENAMETOOLONG: link chains that nest past the OS path limit.
  return code === 'ENOENT' || code === 'ENOTDIR' || code === 'EACCES' || code === 'EPERM' || code === 'ELOOP' || code === 'ENAMETOOLONG';
}

/**
 * Recursively get all markdown files in a directory
 */
const SKIP_DIRS = new Set(['node_modules', '.git']);

const truthy = (raw: string | undefined) => !!raw && ['1', 'true', 'on', 'yes'].includes(raw.trim().toLowerCase());

/** The root a walk is judged from when its caller names none: the directory of the nearest ψ at or above `dir`, else `dir` itself. */
function rootOf(dir: string): string {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    if (path.basename(at) === 'ψ') return path.dirname(at);
    if (path.dirname(at) === at) return path.resolve(dir);
  }
}

const realOf = (p: string) => { try { return realPlace(p); } catch { return p; } };

/** `family` sitting directly under a ψ, or at any depth under a ψ/learn or ψ/memory directory. */
function isFamilyDir(fullPath: string): boolean {
  if (path.basename(fullPath) !== 'family') return false;
  const parts = fullPath.split(path.sep).slice(0, -1);
  if (parts[parts.length - 1] === 'ψ') return true;
  return parts.some((p, i) => parts[i - 1] === 'ψ' && (p === 'learn' || p === 'memory'));
}

/**
 * Every .md under `dir` that is the vault's OWN knowledge (#3353, Nat 2026-12-21: "split memory, to not combo").
 *
 * - A clone, ψ/learn/<org>/<repo>/origin (the source tree /learn studies), is not walked: on M5 clones were 76% of
 *   559,257 documents (memory-oracle: 81 notes of its own, 172,314 documents). ORACLE_INDEX_LEARN_CLONES=1 brings them back.
 * - What leads OUT of the vault is not read, `dir` itself included (vault-scope.ts): what it points at is another repo,
 *   indexed as its own vault. ORACLE_INDEX_FOLLOW_LINKS_OUT=1 follows such links again. A link inside the vault is followed.
 * - A `family/` directory (other oracles' copies) directly under the vault's ψ, or anywhere under ψ/learn or ψ/memory,
 *   is not walked. It is reached through an in-vault symlink or nested inside a walked subtree; a top-level ψ/family is
 *   already walked by no collector. ORACLE_INDEX_FAMILY=1 brings them back.
 * - Each real directory is walked at most once (pulse: ψ/learn/laris-co/pulse-oracle/origin -> pulse-oracle looped), and
 *   node_modules / .git never (#3114 item 3).
 */
export function getAllMarkdownFiles(dir: string, scope: VaultScope = vaultScope(rootOf(dir))): string[] {
  return walk(dir, scope, new Set());
}

function walk(dir: string, scope: VaultScope, seen: Set<string>): string[] {
  const files: string[] = [];
  let real: string;
  try { real = realPlace(dir); } catch (err) { if (skippableFsError(err)) return files; throw err; }
  if (seen.has(real) || !scope.reads(dir)) return files;
  seen.add(real);
  let items: string[];
  try {
    // Sorted: readdir order is the filesystem's, and which copy of a duplicate id wins must not depend on it.
    items = fs.readdirSync(dir).sort();
  } catch (err) {
    if (skippableFsError(err)) return files;
    throw err;
  }
  const clones = truthy(process.env.ORACLE_INDEX_LEARN_CLONES);
  const family = truthy(process.env.ORACLE_INDEX_FAMILY);
  for (const item of items) {
    if (SKIP_DIRS.has(item)) continue;
    const fullPath = path.join(dir, item);
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink()) {
        if (!scope.reads(fullPath)) continue;
        stat = fs.statSync(fullPath);
      }
    } catch (err) {
      if (skippableFsError(err)) continue;
      throw err;
    }
    if (stat.isDirectory()) {
      const parts = fullPath.split(path.sep);
      if (!clones && item === 'origin' && parts[parts.length - 4] === 'learn') continue;
      if (!family && (isFamilyDir(fullPath) || (path.basename(realOf(fullPath)) === 'family' && isFamilyDir(realOf(fullPath))))) continue;
      files.push(...walk(fullPath, scope, seen));
    } else if (item.endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files;
}
