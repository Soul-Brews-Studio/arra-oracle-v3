/**
 * Rows of everybody whose page is a private space's.
 *
 * A project of a private space's name is that space's. An older build read the folder of every project for everybody (the button on the Vaults page), and in such a row the name of the page may
 * say nothing of it: the project stands in a column of its own, or is only `inbox`, which the path gives (auto-derive.ts). So the pages of that name are looked at:
 *   - one of everybody's has the row's words: it is that page's. A private space may keep a copy of it, and closes nothing with that;
 *   - only one in a private space's project has them: the row is that space's. When the row names another repo, a run must give the page that one, by its head;
 *   - none has them, they were edited or are gone: the row is of the project it names, unless a page of everybody's is given that one too. That a path says it
 *     (`ψ/learn/<owner>/<repo>/`) is no sign: such a page is about the repo, and may lie anywhere.
 * What a tool stored was read in no folder, and a row that was open when a caller wrote into it stays open. Reads only.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { groundReader } from '../middleware/private-ground.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { hostProjectsOfPath } from '../middleware/tenant-project.ts';
import { detectProject } from '../server/project-detect.ts';
import { inferProjectFromPath } from './discovery.ts';
import { parseFrontmatterProject } from './frontmatter.ts';
import { isIndexCopy, type IdRow } from './index-copy.ts';
import { byCallers } from './note-words.ts';
import type { fileReader, RowOfFile } from './row-source.ts';

const headOf = (file: string): string | null => { try { return parseFrontmatterProject(fs.readFileSync(file, 'utf-8')); } catch { return null; } };
/** The project a run gives the page: the one its head names, else that of its path, else that of the folder it lies in. */
const projectOf = (file: string, name: string): string | undefined => (headOf(file) ?? inferProjectFromPath(name) ?? detectProject(path.dirname(file)))?.toLowerCase();
const isRepo = (project: string): boolean => hostProjectsOfPath(`${project}/x`).length > 0;

export function pageOwners(sqlite: Database, projects: string[], { has, filesOf, pages, isTheirs, ownerOf }: ReturnType<typeof fileReader>) {
  const groundOf = groundReader(projects), { isChanged, wrote } = byCallers(sqlite);
  return {
    /** May a row of this name be of such a page? No page is opened for it. */
    mayBe: ({ source_file: name, project }: Pick<RowOfFile, 'source_file' | 'project'>): boolean => (!!project && !!groundOf(`${project}/${name}`)) || pages(name).some((file) => !!ownerOf(file)),
    /** The private space, when it is not the row's own. */
    of: (row: RowOfFile & IdRow): string | undefined => {
      if (!isIndexCopy(row)) return undefined;
      const name = row.source_file, project = row.project?.toLowerCase(), all = [...filesOf(row), ...pages(name)], having = isChanged(row.id) ? [] : all.filter((file) => has(file, row));
      if (having.some((file) => !isTheirs(file, row))) return undefined;
      const from = having.find((file) => !project || !isRepo(project) || projectOf(file, name) === project);
      if (from || !project) return from && ownerOf(from);
      if (inferProjectFromPath(name) === project || all.some((file) => !isTheirs(file, row) && projectOf(file, name) === project)) return undefined;
      const owner = groundOf(`${project}/${name}`);
      return !owner || owner === canonicalSpaceId(row.tenant_id ?? 'default') || wrote(row.id, owner) ? undefined : owner;
    },
  };
}
