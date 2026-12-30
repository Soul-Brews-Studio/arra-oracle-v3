/**
 * What an index still has of a file that is not for its space, by the file itself. Its owner closed it by hand after a run had read it:
 *   - he typed `arra_space` or `arra_private` into its head, and it is not for that index's space any more (whose-file.ts);
 *   - he put it into a private space's folder: no file is left under the old name, and the one of that name over there has the row's words.
 * Or it is a page in the folder of a private space's project, which an older build read for everybody (page-owner.ts).
 * No run takes such a file in and no read by path shows it, but the old rows have the text in search and in lists: until the next run, and for good when it was a page in
 * the folder of a project, where a run takes nothing out. So they are closed and counted with the file. What a tool of a space stored stays that space's, whatever is typed into it.
 * A row that a caller brought to the name of such a file is not of it (note-words.ts).
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { folded } from '../cli/notes/spellings.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { isIndexCopy, writesNoFile, type IdRow } from './index-copy.ts';
import { ownFolders } from './left-for.ts';
import { byCallers } from './note-words.ts';
import { readHead } from './note-head.ts';
import { closedToCaller } from './other-space-notes.ts';
import { pageOwners } from './page-owner.ts';
import { fileReader, filesOfRow, projectPlaces, realOf } from './row-source.ts';
import { whoseFile } from './whose-file.ts';

export interface ClosedByHand {
  file: string; rows: string[];
  /** The private space it is for; '' when the head does not say so clearly. */
  space: string;
  /** Of `rows`, when the file lies in that space's folder: what a run made of it, as it made it. Nothing is lost with these. Not the page of a project whose folder is not here: that may be another one of the same name. */
  copies: string[];
}
type Name = { source_file: string; project: string | null };

export function closedByHand(sqlite: Database, o: { root: string; vaultRoot?: string | null }): ClosedByHand[] {
  if (privateSpaces().size === 0) return [];
  const out: ClosedByHand[] = [], roots = [o.root, o.vaultRoot ?? null], projects = projectPlaces(o.root), reader = fileReader(sqlite, roots, projects), { fileOf, has, ownerOf } = reader, owners = pageOwners(sqlite, projects, reader), callers = byCallers(sqlite);
  let folders: Map<string, Array<{ at: string; space: string }>> | null = null;
  const isHere = ({ source_file: file, project }: Name) => [...roots, ...projects].some((dir) => !!dir && fs.existsSync(path.join(dir, file.slice(0, file.indexOf('ψ/')) || (project ?? '')))); // the project stands in the path, else in the column
  const on = sqlite.query('SELECT id, source_file, tenant_id, created_by, project FROM oracle_documents WHERE source_file = ?1 AND project IS ?2');
  for (const name of sqlite.query("SELECT DISTINCT source_file, project FROM oracle_documents WHERE instr(source_file, 'ψ/') > 0").all() as Name[]) {
    const files = filesOfRow({ id: '', ...name }, [...roots, ...projects]), heads = new Map(files.map((file) => [realOf(file), { head: readHead(file), owner: ownerOf(file) }]));
    const over = files.length ? [] : (folders ??= inPrivateFolders(roots)).get(folded(path.basename(name.source_file))) ?? [];
    const isOwned = owners.mayBe(name);
    if (!over.length && !isOwned && ![...heads.values()].some(({ head }) => head)) continue;
    const forms = [name.source_file, ...name.project ? [`${name.project}/${name.source_file}`] : []], by = new Map<string, ClosedByHand>();
    for (const row of on.all(name.source_file, name.project) as Array<IdRow & Name>) {
      if (writesNoFile(row)) continue;
      const me = canonicalSpaceId(row.tenant_id ?? DEFAULT_TENANT_ID), its = files.length && !callers.moved(row.id) ? fileOf(row) : null, on = its && heads.get(its.at);
      const head = on && (!on.owner || on.owner === me) ? on.head : null; // what a private space types into a page of its project closes nobody else's row
      const says = head ? forms.map((form) => whoseFile(form, head)) : [], put = callers.named(row.id) ? undefined : over.find(({ at, space }) => space !== me && has(at, row));
      const owner = isOwned ? owners.of(row) : undefined;
      if (!put && !owner && !(says.some(({ secret }) => secret) && closedToCaller(sqlite, forms, its!.at, me, head))) continue;
      const space = put?.space ?? owner ?? says.find(({ unplaced }) => unplaced === 'outside')?.space ?? '', known = by.get(space) ?? { file: name.source_file, space, rows: [], copies: [] };
      known.rows.push(row.id); by.set(space, known);
      if (put && isIndexCopy(row) && isHere(name) && !callers.wrote(row.id, space)) known.copies.push(row.id);
    }
    out.push(...by.values());
  }
  return out;
}

/** The files in private spaces' own folders, by the last part of their name. */
function inPrivateFolders(roots: Array<string | null>): Map<string, Array<{ at: string; space: string }>> {
  const out = new Map<string, Array<{ at: string; space: string }>>();
  for (const root of roots) for (const [space, files] of root ? ownFolders(root, DEFAULT_TENANT_ID) : []) for (const file of isPrivateSpace(space) ? files : []) {
    const name = folded(path.basename(file)); out.set(name, [...out.get(name) ?? [], { at: path.join(root!, file), space }]);
  }
  return out;
}
