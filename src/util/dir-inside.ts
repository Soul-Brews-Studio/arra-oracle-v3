/**
 * One guard for a directory built from a root and request-derived segments (a project, a space, a name): the directory
 * is the root or under it, judged twice. First as written (`path.resolve`), then as the file system sees it: the real
 * path of the deepest part that already exists, so a link on the way cannot lead somewhere else. The root is judged by
 * its own real path, so a root that is a link works. It throws before anything is created; a caller makes the directory
 * only after it returns.
 */
import fs from 'node:fs';
import path from 'node:path';
import { realPlace } from './state-file.ts';

export const OUTSIDE_ROOT = 'Path is outside its root directory';

export function within(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`);
}

/** Where `target` really is: the real path of its deepest existing ancestor plus the rest. null when a link on the way leads nowhere. */
export function realLocation(target: string): string | null {
  const rest: string[] = [];
  for (let current = target; ;) {
    let exists = false;
    try { fs.lstatSync(current); exists = true; } catch { /* not there yet */ }
    if (exists) {
      try { return path.join(realPlace(current), ...rest); } catch { return null; }
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    rest.unshift(path.basename(current));
    current = parent;
  }
}

/** Is there anything at `target`, a link that leads nowhere included? A name that is taken is never written over. */
export function nameTaken(target: string): boolean {
  try { fs.lstatSync(target); return true; } catch { return false; }
}

/** `root/...segments` as an absolute path, or a throw (OUTSIDE_ROOT) when it is not the root or under it. Creates nothing. */
export function dirInside(root: string, ...segments: string[]): string {
  if (!root || segments.some((segment) => typeof segment !== 'string' || segment.includes('\0'))) throw new Error(OUTSIDE_ROOT);
  const base = path.resolve(root);
  const target = path.resolve(base, ...segments);
  if (!within(base, target)) throw new Error(OUTSIDE_ROOT);
  const realBase = realLocation(base);
  const realTarget = realLocation(target);
  if (!realBase || !realTarget || !within(realBase, realTarget)) throw new Error(OUTSIDE_ROOT);
  return target;
}
