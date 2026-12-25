/**
 * What the last look at a folder found, kept in the index's own settings: so it goes where the index goes, also when an older one is taken back. A file is
 * read again when its stamp (walk.ts) is another one than here. The folders in it are kept only of a big one, where a whole look takes long.
 */
import { getSetting, setSetting, sqlite } from '@/db/index.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import type { Why } from './left-out.ts';

export interface Seen {
  /** When everything in the folder was last looked at. */
  whole: number;
  /** Which folders in it were left to themselves then. */
  apart: string;
  /** Each note that was read, by its name below the folder: its stamp. */
  files: Map<string, string>;
  /** What was looked at and is not read. Such a file stands in `files` as well when it had to be opened to know. */
  left: Map<string, Why>;
  /** Of a big folder: each folder in it, and its stamp. */
  dirs: Map<string, string>;
}
const KEY = 'own_look:';
const maps = ['files', 'left', 'dirs'] as const;

/** What was given up for the sake of somebody else. Its name is theirs too: it is kept as a sign, enough to know it again. */
export const THEIRS: ReadonlySet<Why> = new Set<Why>(['private', 'closed']);
const signOf = (name: string) => `*${Bun.hash(name).toString(36)}`;

export function seenIn(folder: string): Seen | null {
  const text = getSetting(KEY + folder);
  if (!text) return null;
  const kept = JSON.parse(text) as Record<string, unknown>;
  return { ...kept, ...Object.fromEntries(maps.map((name) => [name, new Map(Object.entries(kept[name] ?? {}))])) } as unknown as Seen;
}
export function keepSeen(folder: string, seen: Seen): void {
  const name = (one: string) => (THEIRS.has(seen.left.get(one)!) && !one.startsWith('*') ? signOf(one) : one);
  const kept = (map: ReadonlyMap<string, string>) => Object.fromEntries([...map].map(([one, value]) => [name(one), value]));
  setSetting(KEY + folder, JSON.stringify({ ...seen, ...Object.fromEntries(maps.map((map) => [map, kept(seen[map])])) }));
}
/** The same, with the names again of what a look came to. */
export function withNames(seen: Seen, names: () => Iterable<string>): Seen {
  if (![...seen.left.keys()].some((one) => one.startsWith('*'))) return seen;
  const known = new Map([...names()].map((name) => [signOf(name), name])), again = (one: string) => known.get(one) ?? one;
  const renamed = <T>(map: ReadonlyMap<string, T>) => new Map([...map].map(([one, value]) => [again(one), value]));
  return { ...seen, files: renamed(seen.files), left: renamed(seen.left) };
}
/** For a folder that is named anew: what is known of it may no longer be in the index. */
export const forgetSeen = (folder: string): void => { sqlite.query('DELETE FROM settings WHERE key = ?').run(KEY + folder); };

const SPACES = 'own_private_spaces';
/**
 * Which spaces are private is said in the shell only. This arra keeps in mind that it was told, not the names: true when it was, and this shell does not
 * say it.
 */
export function privateSpacesMissing(): boolean {
  const before = getSetting(SPACES);
  if (process.env.ORACLE_PRIVATE_SPACES === undefined) return before === 'named';
  const now = privateSpaces().size ? 'named' : 'none';
  if (now !== before) setSetting(SPACES, now);
  return false;
}
