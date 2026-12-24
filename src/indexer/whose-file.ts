/**
 * Whose a note's file is, as the file itself says it. Every index walk, every single-file run, a rebuild on a new machine and every read by
 * path ask here, on a server that has no private space yet as well:
 *
 *   1. its folder: ψ/tenants/<space>/, or a project of a private space's name;
 *   2. else the words the server wrote into its head (note-head.ts);
 *   3. else nobody says it, and the rules of the shared folder hold (other-space-notes.ts).
 *
 * A word in a head can only CLOSE a file. Typed by hand it opens nothing, and alone it moves nothing into a space (the move of older notes takes
 * a file home that names the very space whose tool has a note on it: two proofs, src/cli/notes/evidence.ts):
 *   - what lies in a space's folder is that space's, whatever its head says;
 *   - a file that says it is a private space's and lies elsewhere is in no index, that space's own neither, until it is moved there;
 *   - a file that two private spaces could have written, or that says it is private when this server does not know its space as private, is in
 *     no index and is read by nobody, until a person has looked;
 *   - a note a tool stored for a space stays that space's: the row wins over a head somebody edited (other-space-notes.ts).
 */
import { privateOwnersOf, tenantPathOwner } from '../middleware/private-ground.ts';
import { isPrivateSpace } from '../middleware/private-spaces.ts';
import type { NoteHead } from './note-head.ts';

/** Why a file is in no index at all. `outside`: its own space may read it, and has to move it into its folder. */
export type Unplaced = 'outside' | 'two names' | 'not known as private' | 'whose is not said';
export interface Whose {
  /** The one space it can be of; null: nobody says. */
  space: string | null;
  by: 'folder' | 'project' | 'head' | null;
  /** A private space's, or one that calls itself private: a caller that asks for all spaces does not get it either. */
  secret: boolean;
  unplaced?: Unplaced;
  /** Its folder and its head name different spaces, or its head names two. */
  names: string[];
}

/** Nobody says it. */
export const NOBODYS: Whose = { space: null, by: null, secret: false, names: [] };

export function whoseFile(file: string, head: NoteHead | null): Whose {
  const folder = tenantPathOwner(file), project = folder ? null : privateOwnersOf(file)[0] ?? null, ground = folder ?? project;
  const names = [...new Set([...(ground ? [ground] : []), ...head?.spaces ?? []])], [space = null, ...others] = names;
  // The server writes nothing but `true`: a line somebody changed to `false` still says that a space's note was private.
  const saysPrivate = head?.private === 'yes' || (head?.private === 'no word' && space !== null);
  const whose: Whose = { space, by: folder ? 'folder' : project ? 'project' : space ? 'head' : null, secret: saysPrivate || names.some((id) => isPrivateSpace(id)), names };
  if (space === null) return saysPrivate ? { ...whose, unplaced: 'whose is not said' } : whose;
  if (ground ? others.length > 0 && (saysPrivate || others.some((id) => isPrivateSpace(id))) : others.length > 0) return { ...whose, unplaced: 'two names' };
  if (saysPrivate && !isPrivateSpace(space)) return { ...whose, unplaced: 'not known as private' };
  return !ground && isPrivateSpace(space) ? { ...whose, unplaced: 'outside' } : whose;
}

/** Somebody else's. A private space's project is not judged here but by its rows too (other-space-notes.ts, file-owner.ts). */
const notOf = (whose: Whose, me: string | undefined) => whose.space !== null && whose.space !== me && whose.by !== 'project';

/** An index run for `me` leaves the file out. */
export const closedToRun = (whose: Whose, me: string): boolean => whose.unplaced !== undefined || notOf(whose, me);

/** A caller in `me` (undefined: one who asks for all spaces) does not get the file by its path. */
export function closedToReader(whose: Whose, me: string | undefined): boolean {
  if (whose.unplaced && whose.unplaced !== 'outside') return true;
  return notOf(whose, me) && (me !== undefined || whose.secret);
}
