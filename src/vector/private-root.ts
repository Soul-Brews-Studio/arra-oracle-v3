/**
 * Where the private spaces' vectors are (#3436): only the private store, with the space's token, may go there. Asked by
 * both LanceDB openers, the general one and the config's adapter. A folder is known by what it is on disk (device and inode), since a path can be
 * spelled in another case or go through a link, and by its name, for the root of another data dir or one not made yet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { privateVectorRoot } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

const NOT_SAFE = 'the vector folder is not safe to open';

/** The private root, and where a restore stages its copy of a store. */
function roots(env = process.env): string[] {
  const root = privateVectorRoot(env);
  return [root, path.join(path.dirname(root), 'private-restore')];
}

/** For a path without links, `.` or `..`; its last parts need not exist. */
export function inPrivateRoot(real: string): boolean {
  const named = roots().map((root) => path.basename(root));
  if (real.split(path.sep).some((name) => named.includes(name.toLowerCase()))) return true;
  const there = roots().flatMap((root) => fs.statSync(root, { throwIfNoEntry: false }) ?? []);
  if (there.length === 0) return false;
  for (let folder = real; ; folder = path.dirname(folder)) {
    const stat = fs.statSync(folder, { throwIfNoEntry: false });
    if (stat && there.some((root) => stat.dev === root.dev && stat.ino === root.ino)) return true;
    if (folder === path.dirname(folder)) return false;
  }
}

/** Follows every link on the way, also a link whose target is not there yet: a first write would make it. */
function whereItLeads(target: string, links = { left: 40 }): string {
  const whole = path.isAbsolute(target) ? target : `${process.cwd()}${path.sep}${target}`;
  const top = path.parse(whole).root;
  let at = top;
  // Not normalised first: after a link, `..` is the parent of the link's target.
  for (const part of whole.slice(top.length).split(path.sep)) {
    if (part === '' || part === '.') continue;
    if (part === '..') { at = path.dirname(at); continue; }
    const next = path.join(at, part);
    if (!fs.lstatSync(next, { throwIfNoEntry: false })?.isSymbolicLink()) { at = next; continue; }
    if (links.left-- <= 0) throw new VectorStoreUnavailable(NOT_SAFE);
    const to = fs.readlinkSync(next);
    at = whereItLeads(path.isAbsolute(to) ? to : `${at}${path.sep}${to}`, links);
  }
  return at;
}

/** A local path out of what LanceDB takes as a place; null for a store elsewhere. */
function localPlace(place: string): string | null {
  if (/^file[a-z+.-]*:/i.test(place)) return decodeURIComponent(place.replace(/^[^:]+:\/*/, '/'));
  return /^[a-z][a-z0-9+.-]+:\/\//i.test(place) ? null : place;
}

/** Throws when a LanceDB folder, or the table in it, leads into a private root: as written, or as the disk resolves it. */
export function refusePrivatePlace(dir: string, collection: string): void {
  const local = localPlace(dir);
  if (local === null) return;
  let unsafe: boolean;
  try {
    const table = `${local}${path.sep}${collection}.lance`;
    unsafe = [local, table].some((target) => inPrivateRoot(path.resolve(target)) || inPrivateRoot(whereItLeads(target)));
  } catch { unsafe = true; } // what cannot be looked at is not opened
  if (unsafe) throw new VectorStoreUnavailable(NOT_SAFE);
}
