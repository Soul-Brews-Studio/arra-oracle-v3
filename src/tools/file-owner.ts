/**
 * Whose file is it? Asked with the real file, for every row that names it.
 *   - A private space owns a file by its folder or project, and by a row that is not the indexer's. A row the indexer wrote because it walked
 *     the server's folders for that space does not take a note from a space that has a row of its own there. An index run copies the
 *     `ingested_by` of a learned note into its row: such a copy counts as the indexer's when it can be told from a learned row (`copiedFrom`).
 *     A row of the caller has to be true to the file as well (`provenOn`); against a row of a private tool nothing a row or a file says counts.
 *   - A row somebody posted (POST /api/doc) is no right to a file another space has a row on. Nor is a learning, for a write, whose id does
 *     not name its file: PUT /api/learn/:id can change where one points.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'bun:sqlite';
import { NAMED_BY_CALLER } from '../server/indexed-source.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { privateOwnersOf } from '../middleware/private-ground.ts';
import { openAsGiven } from '../indexer/closed-notes.ts';
import { trueToFile } from '../indexer/true-to-file.ts';
import { realPlace } from '../util/state-file.ts';
import { canonicalForms, hardLinkOwners, sourceFileClaimedElsewhere, tenantPathOwner } from './read-owner.ts';

type Roots = Array<string | null | undefined>;

/** One comparison form of a path: slashes one way, dots resolved, Unicode compatibility form, lower case. */
const fold = (p: string) => path.posix.normalize(p.replace(/[\\/]+/g, '/')).replace(/^\.\//, '').normalize('NFKC').toLowerCase();
const realOf = (p: string): string | null => { try { return realPlace(p); } catch { return null; } };
const under = (dir: string | null, file: string) => !!dir && file.startsWith(dir + path.sep);

const INDEXERS = new Set<string | null>(['indexer', 'retro_indexer']);
/** What the caller's own rows on the file are worth, best first; `none` when it has no row there. */
type Standing = 'own' | 'pointed' | 'posted' | 'none';
interface OwnRow { id: string; type: string | null; created_by: string | null; source_file: string; at: number }

/** A learning's id is made from its file's name (`learning_<name>`, the indexer's `learning_<path>` and `learning_<path>_<n>`), with the space in front or not. */
function idNamesFile({ id, source_file }: OwnRow): boolean {
  const name = path.posix.basename(fold(source_file)).replace(/\.[^.]*$/, ''), bare = `/${fold(id).replace(/^[^:]*:/, '').replace(/__chunk_\d+$/, '')}`;
  return [bare, bare.replace(/_(sub_)?\d+$/, '')].some((one) => one.endsWith(`/${name}`) || one.endsWith(`_${name}`));
}
/** An id the indexer took from the note's own frontmatter, or made from a hash of its path, says nothing about the name. */
const indexerNamedIt = ({ id, created_by }: OwnRow) => INDEXERS.has(created_by) && !/^([^:]*:)?learning_(?!(psi_learn|psi_inbox|vault_extra)_)/i.test(id);

/** The rows of the caller on these names; `caller` undefined = of every space that is not private. */
function rowsOf(sqlite: Database, names: string[], caller: string | undefined): OwnRow[] {
  const hidden = [...privateSpaces()], spaces = caller ? [caller.toLowerCase()] : hidden;
  const marks = (list: unknown[]) => list.map(() => '?').join(',');
  return sqlite.prepare(`SELECT id, type, created_by, source_file, rowid AS at FROM oracle_documents WHERE source_file COLLATE NOCASE IN (${marks(names)})
    AND lower(COALESCE(tenant_id, 'default')) ${caller ? '' : 'NOT '}IN (${marks(spaces)})`).all(...names, ...spaces) as OwnRow[];
}
const worth = (row: OwnRow): Standing => row.created_by === NAMED_BY_CALLER ? 'posted' : row.type !== 'learning' || idNamesFile(row) || indexerNamedIt(row) ? 'own' : 'pointed';
function standing(sqlite: Database, names: string[], caller: string | undefined): Standing {
  const found = new Set(rowsOf(sqlite, names, caller).map(worth));
  return (['own', 'pointed', 'posted'] as const).find((s) => found.has(s)) ?? 'none';
}
/** A private space's row on the file. */
interface PrivateRow { id: string; space: string; created_by: string | null; source_file: string; hashed: number; at: number }
/**
 * Is this private row, which says "learned", only an index run's copy of the caller's note? The run gives a row the id in the note's
 * frontmatter with the space in front (`relic:<id>`, then `_<n>` or a chunk; src/indexer/index.ts), and `ingested_by` from there too. So the
 * caller must have the row with that very id, signed with the same name. The id alone is no sign: a caller may choose `relic:x` for a note.
 * So the copy must also carry the indexer's fingerprint (empty while a run writes it) and be the younger row. Any doubt leaves the note private.
 */
function copiedFrom(mine: OwnRow[], { id, space, created_by, hashed, at }: PrivateRow): boolean {
  if (!created_by || !hashed || !id.toLowerCase().startsWith(`${space}:`)) return false;
  const whole = id.slice(space.length + 1).replace(/__chunk_\d+$/, ''), learned = [whole, whole.replace(/_\d+$/, '')];
  return mine.some((row) => learned.includes(row.id) && row.created_by === created_by && worth(row) === 'own' && row.at < at);
}
/** The server's owner looked into the file and gave it back to the default space (notes give-back): that stands against a private tool's row too. */
const givenBack = (sqlite: Database, file: string | null, caller: string | undefined) => !!file && (caller ?? 'default').toLowerCase() === 'default' && openAsGiven(sqlite, file);
/**
 * A run for a private space read this file, and the caller has a row there. That row may have been pointed at the path before the private
 * space's note came to it: so one of the caller's rows has to be made of this file (true-to-file.ts), or a person gave the file back.
 */
const provenOn = (sqlite: Database, file: string, mine: OwnRow[], caller: string | undefined): boolean =>
  mine.some((row) => worth(row) === 'own' && trueToFile(sqlite, () => [file])(row)) || givenBack(sqlite, file, caller);
const namesOf = (input: string, real: string | null, roots: Roots) => [...new Set([input, path.posix.normalize(input), ...(real ? canonicalForms(real, roots, input) : [])])];

/** For a read by path: the caller has only posted rows on the file, and another space has a row on it. */
export const postedOnAnothersFile = (sqlite: Database, input: string, real: string, roots: Roots, caller: string | undefined): boolean =>
  !!caller && standing(sqlite, namesOf(input, real, roots), caller) === 'posted' && sourceFileClaimedElsewhere(sqlite, input, real, roots, caller);

/**
 * True when a private space other than the caller owns the file: by its folder (`ψ/tenants/<id>/`, a project of that name), by a row of its
 * own on the file under any spelling (one the indexer wrote yields to the caller's own row), by a row whose file is really this one through
 * a linked folder, or by a hard link. `real` is null when there is no file on disk: then the path as written is judged. `roots[0]` is the
 * server's own root: its own ψ is the default space's, whatever repository it lies in.
 */
export function privateSpaceOwns(sqlite: Database, input: string, real: string | null, roots: Roots, caller: string | undefined): boolean {
  const ids = new Set([...privateSpaces()].filter((id) => id !== caller?.toLowerCase()));
  if (!ids.size) return false;
  const file = real ? realOf(real) ?? real : null;
  const forms = [...new Set([input, ...(file ? canonicalForms(file, roots, input) : [])])];
  if (forms.some((form) => ids.has(tenantPathOwner(form) ?? ''))) return true;
  const ownPsi = !!file && !!roots[0] && under(realOf(path.join(roots[0], 'ψ')), file);
  if (!ownPsi && forms.some((form) => privateOwnersOf(form).some((owner) => ids.has(owner)))) return true;

  const names = new Set(forms.map(fold));
  const base = file ? path.posix.basename(fold(file)) : null;
  const rows = sqlite.prepare(`SELECT id, lower(tenant_id) AS space, created_by, source_file, index_hash IS NOT NULL AS hashed, rowid AS at
    FROM oracle_documents WHERE lower(tenant_id) IN (${[...ids].map(() => '?').join(',')})`).all(...ids) as PrivateRow[];
  let walked = false, mine: OwnRow[] | null = null;
  for (const row of rows) {
    const { source_file, created_by } = row;
    if (walked && INDEXERS.has(created_by)) continue;
    const name = fold(source_file);
    // the same file under a linked folder's name: only a row with the same file name is looked up on disk
    if (!names.has(name) && !(file && path.posix.basename(name) === base && roots.some((root) => !!root && realOf(path.resolve(root, source_file)) === file))) continue;
    if (!INDEXERS.has(created_by) && !copiedFrom(mine ??= rowsOf(sqlite, namesOf(input, file, roots), caller), row) && !givenBack(sqlite, file, caller)) return true;
    walked = true;
  }
  if (file && [...hardLinkOwners(sqlite, file, roots)].some((owner) => ids.has(owner))) return true;
  if (!walked) return false;
  mine ??= rowsOf(sqlite, namesOf(input, file, roots), caller);
  return !mine.some((row) => worth(row) === 'own') || (!!file && !provenOn(sqlite, file, mine, caller));
}

/**
 * May `tenantId` not change this file? True when it lies in another space's folder, when it has another name that is another space's (a hard
 * link), or when another space has a row on it and the caller none of its own. A file in the caller's own folder stays the caller's.
 */
export function fileOfAnotherSpace(sqlite: Database, sourceFile: string, real: string | null, roots: Roots, tenantId: string): boolean {
  if (privateSpaceOwns(sqlite, sourceFile, real, roots, tenantId)) return true;
  const own = tenantId.toLowerCase();
  const forms = real ? canonicalForms(real, roots) : [sourceFile];
  const ownFolder = forms.some((form) => tenantPathOwner(form) === own) || forms.some((form) => privateOwnersOf(form).includes(own));
  if (ownFolder) return false;
  if (forms.some((form) => tenantPathOwner(form)) || (real && [...hardLinkOwners(sqlite, real, roots)].some((owner) => owner !== own))) return true;
  return standing(sqlite, namesOf(sourceFile, real, roots), tenantId) !== 'own' && sourceFileClaimedElsewhere(sqlite, sourceFile, real, roots, tenantId);
}
