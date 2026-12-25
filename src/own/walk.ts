/**
 * One look at a folder: which files are notes, what is compared to see that one changed, and what is not read there and why. It reads names and dates,
 * no text.
 *
 * No link is followed, but for one: the ψ of a git clone may be a link into a vault. It is read when it is the ψ of that very project
 * (indexer/vault-scope.ts), once, and where it lies when that is below this folder too.
 */
import fs from 'node:fs';
import path from 'node:path';
import { vaultScope, type VaultScope } from '@/indexer/vault-scope.ts';
import { assertPrivateSpacesKnown } from '@/vault/private-setting.ts';
import { LeftOut, type Why } from './left-out.ts';
import { PrivateGround } from './private-ground.ts';

export interface Walked {
  /** Each note's file, and its stamp: another one when its words, its name or its size changed. */
  notes: Map<string, string>;
  /** Each folder that was opened, and its stamp: another one when something in it came, went or got another name. */
  dirs: Map<string, string>;
  left: LeftOut;
  /** Not looked into this time: nothing is known to be gone there. */
  unseen: string[];
}
/** Folders that are not looked into, and why. */
export type Leave = ReadonlyMap<string, Why>;
export interface How {
  leave?: Leave;
  /** A folder whose own notes were read before it became a git clone goes on being read. */
  readBefore?: (dir: string) => boolean;
  /** This arra was told before which spaces are private, and this shell does not say it: what may be theirs is not opened. */
  unsure?: boolean;
}
/** What a look before this one found, for `lookAgain`. */
export interface Before { files: Iterable<string>; dirs: ReadonlyMap<string, string> }

export const NOTE = /\.(?:md|mdx|txt)$/i;
const PROGRAMS = new Set([
  'node_modules', 'bower_components', 'site-packages', 'dist', 'build', 'target', 'vendor', 'venv', '__pycache__', 'Pods', 'Library', 'Applications',
]);
/** Folders that a Mac shows as one thing. */
const ONE_THING = /\.(?:app|framework|bundle|photoslibrary|xcodeproj)$/i;
/** Below these a vault keeps the ψ of each project: `github.com/<owner>/<project>/ψ`. */
const HOSTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org']);
const STUDIED = /\/ψ\/learn\/[^/]+\/[^/]+\/origin$/;
const TOO_BIG = 2 * 1024 * 1024; // as `arra mine` has it
const JUST_NOW = 2000;

/**
 * The time the system writes down with every change of a file, and its size. It is only compared with the one before: a clock can go back. What changed
 * just now has none: some disks count in steps of two seconds, and a second change in the same step would not be seen.
 */
const stampOf = ({ ctimeMs, size }: fs.Stats, now: number): string =>
  (Math.abs(now - ctimeMs) < JUST_NOW ? '' : `${Math.round(ctimeMs * 1000).toString(36)}.${size.toString(36)}`);
export const sameStamp = (one: string | undefined, other: string | undefined): boolean => !!one && one === other;

const realOf = (place: string) => { try { return fs.realpathSync.native(place); } catch { return null; } };

/** Is a place below `root` one that a look at `root` does not come to, going by the names on the way to it? */
export function passedOver(root: string, below: string): boolean {
  const parts = below.split(path.sep);
  return parts.some((name, i) => {
    const place = path.join(root, ...parts.slice(0, i + 1));
    if (name.startsWith('.') || PROGRAMS.has(name) || ONE_THING.test(name) || STUDIED.test(place)) return true;
    try { return fs.lstatSync(place).isSymbolicLink() || (parts[i + 1] !== 'ψ' && fs.existsSync(path.join(place, '.git'))); } catch { return false; }
  });
}

class Look implements Walked {
  notes = new Map<string, string>();
  dirs = new Map<string, string>();
  left = new LeftOut();
  unseen: string[] = [];
  private readonly now = Date.now();
  private readonly links: string[] = [];
  private readonly scope: VaultScope;
  private readonly ground: PrivateGround;
  private readonly leave: Leave;
  private readonly readBefore: (dir: string) => boolean;

  constructor(private readonly root: string, { leave = new Map(), readBefore = () => false, unsure = false }: How) {
    this.scope = vaultScope(root);
    this.ground = new PrivateGround(root, unsure);
    this.leave = leave;
    this.readBefore = readBefore;
  }

  /** The names in a folder; null when it may not be opened. Its stamp is taken before: what comes in between is seen the next time. */
  names(dir: string): fs.Dirent[] | null {
    try {
      const stamp = stampOf(fs.statSync(dir), this.now), names = fs.readdirSync(dir, { withFileTypes: true });
      names.sort((one, other) => (one.name < other.name ? -1 : 1)); // each disk has an order of its own, and the first one is said as the example
      this.dirs.set(dir, stamp);
      return names;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; // it went away between two looks
      this.shut(dir); this.dirs.set(dir, '');
      return null;
    }
  }
  private shut(place: string): void { this.left.add('shut', place); this.unseen.push(place); }

  file(full: string): void {
    let stat: fs.Stats | undefined;
    try { stat = fs.statSync(full, { throwIfNoEntry: false }); } catch { this.shut(full); return; }
    if (!stat?.isFile()) return;
    if (!stat.size) this.left.add('empty', full);
    else if (stat.size > TOO_BIG) this.left.add('big', full);
    else this.notes.set(full, stampOf(stat, this.now));
  }

  folder(dir: string): void {
    if (this.ground.isPrivate(dir)) return this.left.add('private', dir);
    if (this.ground.cannotTell(dir)) return this.closedTo(dir);
    const names = this.names(dir);
    if (!names) return;
    if (dir !== this.root && names.some(({ name }) => name === '.git') && !this.readBefore(dir)) this.clone(dir, names);
    else for (const entry of names) this.entry(dir, entry);
  }

  entry(dir: string, entry: fs.Dirent, known: (dir: string) => boolean = () => false): void {
    const { name } = entry, full = path.join(dir, name), apart = this.leave.get(full);
    if (name.startsWith('.')) return this.left.add('hidden', full);
    if (apart) return this.left.add(apart, full);
    if (entry.isSymbolicLink()) { if (name === 'ψ') this.links.push(full); else this.left.add('link', full); return; }
    if (!entry.isDirectory()) return entry.isFile() && NOTE.test(name) ? this.file(full) : this.left.add(entry.isFile() ? 'other' : 'no text', full);
    if (known(full)) return;
    if (PROGRAMS.has(name) || ONE_THING.test(name)) return this.left.add('program', full);
    if (STUDIED.test(full)) return this.left.add('studied', full);
    if (name === 'ψ') return this.psi(full);
    if (path.basename(dir) === 'tenants' && !this.scope.reads(full)) return this.left.add('private', full); // ψ/tenants/<space>: another space's notes
    this.folder(full);
  }

  /** A folder of notes of the fleet. One that has a private space in it is not opened when this shell does not say which spaces are private. */
  psi(dir: string): void {
    this.ground.learnFromVaultOf(dir);
    try { assertPrivateSpacesKnown(dir); } catch { this.ground.learnFrom(dir); return this.closedTo(dir); }
    if (this.scope.reads(dir)) this.folder(dir); else this.left.add('private', dir);
  }
  closedTo(dir: string): void { this.left.add('closed', dir); this.unseen.push(dir); }

  /** Somebody's program: only its ψ is read, and, when it is a vault, the ψ of each project in it. */
  private clone(dir: string, names: fs.Dirent[]): void {
    this.left.add('clone', dir);
    for (const entry of names) {
      if (entry.name === 'ψ') this.entry(dir, entry);
      if (!HOSTS.has(entry.name) || !entry.isDirectory()) continue;
      const below = (place: string) => (this.names(place) ?? []).filter((one) => one.isDirectory()).map((one) => path.join(place, one.name));
      for (const project of below(path.join(dir, entry.name)).flatMap(below)) {
        for (const one of this.names(project) ?? []) if (one.name === 'ψ') this.entry(project, one);
      }
    }
  }

  /** The folder that was named. */
  start(may: boolean): this {
    if (may && !this.ground.isUnnamed(this.root)) this.folder(this.root); else this.closedTo(this.root);
    return this;
  }

  /** What can only be told at the end. */
  finish(): this {
    this.followLinks();
    for (const file of this.ground.grew ? [...this.notes.keys()] : []) {
      if (!this.ground.isPrivate(file)) continue;
      this.notes.delete(file);
      this.left.add('private', file);
    }
    if (!this.unseen.includes(this.root) && this.ground.isUnnamed(this.root)) this.closedTo(this.root); // a link in it told that all of it is theirs
    return this;
  }

  /** The links that wait: each place once, and not when it was looked into anyway. */
  private followLinks(): void {
    const root = realOf(this.root) ?? this.root, been = new Set<string>();
    for (const link of this.links.sort()) {
      const real = realOf(link);
      if (!real || !fs.statSync(real).isDirectory() || !this.scope.reads(link)) { this.left.add('link', link); continue; }
      if (been.has(real) || (real.startsWith(`${root}/`) && this.dirs.has(this.root + real.slice(root.length)))) continue;
      been.add(real);
      this.psi(link);
    }
  }
}

/** May this folder not be opened, then what the system says is thrown (trouble.ts knows what to type). */
export const openOrThrow = (dir: string): void => { fs.readdirSync(dir); };

/** One that is a ψ, or lies in one, is opened only when this shell says which spaces are private: their notes may lie there under any name. */
function mayOpen(root: string, { unsure = false }: How): boolean {
  const psi = /^(.*?\/ψ)(?:\/|$)/.exec(realOf(root) ?? root)?.[1];
  try { if (psi) assertPrivateSpacesKnown(psi); return !psi || !unsure; } catch { return false; }
}

/** Everything in a folder. */
export function walkNotes(root: string, how: How = {}): Walked {
  return new Look(root, how).start(mayOpen(root, how)).finish();
}

/**
 * The same for a folder with very much in it, by what the look before found: a folder whose stamp is as it was holds the same names, so only the known
 * notes in it are looked at. What it says is left out is not all of it. Null: something changed that takes a whole look, as when a folder is not there
 * under its name any more. Another one may have the name now, a link too, or the same one in other capitals, which a Mac answers to as well.
 */
export function lookAgain(root: string, how: How, before: Before): Walked | null {
  if (how.unsure || !mayOpen(root, how)) return null;
  const look = new Look(root, how), opened = new Set<string>(), found = new Set<string>([root]), now = Date.now();
  for (const [dir, stamp] of before.dirs) {
    const psi = path.basename(dir) === 'ψ'; // the one that may be a link
    if (psi) { try { assertPrivateSpacesKnown(dir); } catch { return null; } }
    let there: fs.Stats | undefined;
    try { there = (psi || dir === root ? fs.statSync : fs.lstatSync)(dir, { throwIfNoEntry: false }) as fs.Stats | undefined; } catch { return null; }
    if (!there?.isDirectory()) return null;
    if (sameStamp(stamp, stampOf(there, now))) { look.dirs.set(dir, stamp); continue; }
    const names = look.names(dir);
    if (names?.some(({ name }) => name === '.git' || name === 'ψ')) return null;
    opened.add(dir);
    for (const entry of names ?? []) look.entry(dir, entry, (one) => before.dirs.has(one) && !!found.add(one));
  }
  for (const dir of before.dirs.keys()) if (opened.has(path.dirname(dir)) && !found.has(dir)) return null;
  for (const file of before.files) if (!opened.has(path.dirname(file))) look.file(file);
  return look.finish();
}
