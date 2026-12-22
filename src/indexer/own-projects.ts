/**
 * A space's own projects (#3388). A named space that is not the store admin may index only the vaults whose project is
 * its own: POST /api/indexer/reindex with no path, POST /api/indexer/vaults/ingest and the reindex of POST /api/vault/sync
 * all ask here. The owner rule itself is the one the file routes and vault sync already use; it is imported in ONE place
 * (below), so moving that rule changes one line.
 *
 * The root's own ψ ('(root)') is nobody's: it is the shared vault. A private space's vault belongs to that space only.
 */
import fs from 'fs';
import path from 'path';
import { projectMatchesTenant } from '@/routes/files/tenant.ts';
import { privateSpaceOfProject } from '@/middleware/private-spaces.ts';
import { DEFAULT_TENANT_ID, runWithTenant } from '@/middleware/tenant.ts';
import { resolveIndexerRepoRoot, runOracleReindex } from './runner.ts';
import { findVaults, VAULT_HOSTS } from './vault-scan.ts';

export interface OwnVault { project: string; dir: string }
export interface OwnRetro extends OwnVault { file: string }
export interface OwnReindexResult { ok: true; projects: string[] }

const ROOT_PROJECT = '(root)';

/** True when `project` (github.com/org/repo, as the vault scan names it) is the named space's own. Never true for no space or the default space. */
export function ownsProject(project: string, space: string | undefined): boolean {
  const id = space?.trim().toLowerCase();
  if (!id || id === DEFAULT_TENANT_ID || !project.trim() || project === ROOT_PROJECT) return false;
  if (VAULT_HOSTS.includes(id)) return false; // a space named like a host would own every project under it
  const privateOwner = privateSpaceOfProject(project);
  if (privateOwner && privateOwner !== id) return false;
  return projectMatchesTenant(project, id);
}

/** The space's own vaults under one root, in a stable order; `dir` is the project directory (the parent of its ψ). */
export function ownVaults(root: string, space: string | undefined): OwnVault[] {
  return findVaults(root, (project) => ownsProject(project, space)).filter((v) => v.project !== ROOT_PROJECT)
    .map((v) => ({ project: v.project, dir: path.dirname(v.psiDir) }));
}

/** The own vault a file sits in (its ψ/memory/retrospectives), by real path, so a link out of the vault is not followed. `dir` and `file` are real paths. */
export function ownVaultOfRetro(vaults: OwnVault[], filePath: string): OwnRetro | undefined {
  let file: string;
  try { file = fs.realpathSync(path.resolve(filePath)); } catch { return undefined; }
  for (const vault of vaults) {
    try {
      const dir = fs.realpathSync(vault.dir);
      if (file.startsWith(path.join(dir, 'ψ', 'memory', 'retrospectives') + path.sep)) return { project: vault.project, dir, file };
    } catch { /* a vault that went away is nobody's */ }
  }
  return undefined;
}

export type OwnFilter = (project: string) => boolean;
type IndexOwn = (root: string, onlyProjects: OwnFilter) => Promise<unknown>;

const indexOwn: IndexOwn = (root, onlyProjects) => runOracleReindex({ repoRoot: root, append: true, onlyProjects });

/**
 * Index the space's own vaults into that space: ONE run from the root that collects only those vaults, so a row keeps the
 * id and source path a whole-root run gives it (two own vaults with the same file name stay two rows, and rows an earlier
 * whole-root run of this space wrote are updated, not doubled). Append mode: it never deletes. With no own vault nothing runs.
 */
export async function reindexOwnProjects(space: string, root: string = resolveIndexerRepoRoot(), index: IndexOwn = indexOwn): Promise<OwnReindexResult> {
  const projects = ownVaults(root, space).map((v) => v.project);
  if (projects.length) await runWithTenant(space, () => index(root, (project) => ownsProject(project, space)));
  return { ok: true, projects };
}
