/** Oracle Vault Migration Tool — copies ghq ψ/ knowledge into a central vault. */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { getSetting, sqlite } from '../db/index.ts';
import { detectProject } from '../server/project-detect.ts';
import { belongsInVault, ensureFrontmatterProject, isProjectCategory, mapToVaultPath } from './path-mapping.ts';
import { withoutPrivateFiles, writtenBy } from './private-copies.ts';
import { assertPrivateSpacesKnown } from './private-setting.ts';
import { walkFiles } from './discovery.ts';
import { gitHistory } from './git-history.ts';
import { refusePrivateFiles } from './private-block.ts';
import { commitMigrated } from './migrate-commit.ts';
import { notInVault, replaceWithLink } from './replace-with-link.ts';
import { replaceable, sameFileContent } from './sync-plan.ts';
import { ghqListPaths } from './ghq.ts';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { isPrivateSpace, privateSpaceOfProject, privateSpaces } from '../middleware/private-spaces.ts';
import { projectMatchesTenant } from '../middleware/tenant-project.ts';

function resolveVaultPath(repo: string): string {
  const [first] = ghqListPaths(repo);
  if (!first) throw new Error(`Vault repo "${repo}" not found via ghq.`);
  return first;
}

/**
 * The files a migrate run would actually copy out of one repo's ψ/.
 *
 * `--list` and the copy loop must agree on this number, so both call it. They used to
 * disagree: `--list` printed the raw walk while the loop skipped `.gitkeep` inline, so the
 * count it advertised was never the count it copied.
 *
 * This replaces a private near-duplicate of `walkFiles` that had drifted from the exported
 * one in `discovery.ts` — it lacked the `try/catch` around `lstat` and the separator
 * normalisation that `belongsInVault`/`isProjectCategory` need to match a `ψ/…` prefix.
 */
function migratableFiles(psiDir: string, repoPath: string, project?: string | null): Array<{ relativePath: string; fullPath: string }> {
  return withoutPrivateFiles(sqlite, migratable(psiDir, repoPath), { project, roots: [repoPath] });
}

const migratable = (psiDir: string, repoPath: string) => walkFiles(psiDir, repoPath).filter(
  ({ relativePath }) => path.basename(relativePath) !== '.gitkeep' && belongsInVault(relativePath),
);

interface RepoInfo { repoPath: string; project: string; fileCount: number }
interface MigrateOptions { dryRun: boolean; symlink?: boolean; tenantId?: string }
interface MigrateResult {
  reposFound: number;
  filesCopied: number;
  repos: RepoInfo[];
  skipped: string[];
  symlinked: string[];
  /** With `symlink`: repos whose ψ stays, because the vault does not have everything in it. */
  notSymlinked?: string[];
  /** Where the replaced ψ folders are. Nothing is removed: that is for a person to do. */
  movedAside?: string[];
  /** Files not copied: a private space's, or a list that names its notes. */
  leftOut?: number;
  /** Vault files left as they are: no commit has their text, or a note's row names them. */
  kept?: number;
}

function findPsiRepos(): Array<{ repoPath: string; psiDir: string }> {
  try {
    execSync('ghq root', { encoding: 'utf-8' });
  } catch {
    throw new Error('ghq not found. Install ghq to use vault:migrate.');
  }

  const results: Array<{ repoPath: string; psiDir: string }> = [];
  const repos = ghqListPaths();
  for (const repoPath of repos) {
    if (!repoPath) continue;
    const psiDir = path.join(repoPath, 'ψ');
    if (fs.existsSync(psiDir) && fs.statSync(psiDir).isDirectory()) results.push({ repoPath, psiDir });
  }
  return results;
}

function migrate(opts: MigrateOptions): MigrateResult {
  const { dryRun, symlink, tenantId } = opts;
  const repo = getSetting('vault_repo');
  if (!repo) throw new Error('Vault not initialized. Run vault:init first.');

  // #3383: a private space never syncs into the shared vault (the route refuses it too).
  if (isPrivateSpace(tenantId)) return { reposFound: 0, filesCopied: 0, repos: [], skipped: [], symlinked: [] };
  const vaultPath = resolveVaultPath(repo);
  const psiRepos = findPsiRepos();
  refusePrivateFiles(sqlite, vaultPath, { roots: psiRepos.map((repo) => repo.repoPath) }); // before a file is copied
  const result: MigrateResult = {
    reposFound: tenantId ? 0 : psiRepos.length,
    filesCopied: 0,
    repos: [],
    skipped: [],
    symlinked: [],
  };
  const vaultRealPath = fs.realpathSync(vaultPath);
  const history = gitHistory(vaultPath);
  const written: string[] = []; // #3388: only these paths are staged, never `git add -A`

  for (const { repoPath, psiDir } of psiRepos) {
    const project = detectProject(repoPath) ?? null;
    if (!project) {
      if (!tenantId) result.skipped.push(`${repoPath} (cannot detect project)`);
      continue;
    }
    if (tenantId && !projectMatchesTenant(project, tenantId)) continue;
    // #3383: the vault is shared; a repo matching ANY private space (other than the caller's own exact id) is never swept in.
    // Fail closed on purpose: any path segment naming a private space counts (privateSpaceOfProject), not just the owner.
    if ([...privateSpaces()].some((id) => id !== tenantId?.toLowerCase() && privateSpaceOfProject(project, id))) {
      result.skipped.push(`${repoPath} (private space)`);
      if (!tenantId) result.reposFound--;
      continue;
    }
    if (tenantId) result.reposFound++;

    if (repoPath.match(/\.wt[-/]/)) {
      result.skipped.push(`${repoPath} (worktree)`);
      continue;
    }
    try {
      if (fs.lstatSync(psiDir).isSymbolicLink()) {
        result.skipped.push(`${repoPath} (already symlinked)`);
        continue;
      }
    } catch { /* doesn't exist, continue */ }

    const repoRealPath = fs.realpathSync(repoPath);
    if (repoRealPath === vaultRealPath) {
      result.skipped.push(`${repoPath} (vault repo itself)`);
      continue;
    }

    try { assertPrivateSpacesKnown(psiDir); } catch (error) {
      result.skipped.push(`${repoPath} (${(error as Error).message})`);
      continue;
    }

    const files = migratableFiles(psiDir, repoPath, project);
    if (privateSpaces().size) { const left = migratable(psiDir, repoPath).length - files.length; if (left) result.leftOut = (result.leftOut ?? 0) + left; }
    const live = writtenBy(sqlite, DEFAULT_TENANT_ID, files.map((file) => mapToVaultPath(file.relativePath, project)));
    const copyOf = (relativePath: string, fullPath: string) => fullPath.endsWith('.md') && isProjectCategory(relativePath)
      ? ensureFrontmatterProject(fs.readFileSync(fullPath, 'utf-8'), project)
      : undefined;
    const planned = new Set<string>(); // what the vault has or gets, for the dry run
    let fileCount = 0;
    for (const { relativePath, fullPath } of files) {
      const vaultRelPath = mapToVaultPath(relativePath, project);
      const dest = path.join(vaultPath, vaultRelPath);
      const content = copyOf(relativePath, fullPath);

      if (sameFileContent(dest, fullPath, content)) { planned.add(relativePath); continue; }
      if (fs.existsSync(dest) && (live.has(vaultRelPath) || !replaceable(history, dest))) { result.kept = (result.kept ?? 0) + 1; continue; }
      planned.add(relativePath);

      if (!dryRun) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        if (content !== undefined) fs.writeFileSync(dest, content);
        else fs.copyFileSync(fullPath, dest);
        written.push(path.relative(vaultPath, dest));
      }
      fileCount++;
    }

    result.repos.push({ repoPath, project, fileCount });
    result.filesCopied += fileCount;
    if (symlink) {
      const refused = (left: number) => (result.notSymlinked ??= []).push(`${project}: ψ stays a folder, ${left} file(s) in it are not in the vault (a private space's, messages in ψ/inbox, links, or a different file of that name there)`);
      const inVault = (relativePath: string, fullPath: string) => sameFileContent(path.join(vaultPath, mapToVaultPath(relativePath, project)), fullPath, copyOf(relativePath, fullPath));
      if (dryRun) {
        const left = notInVault(psiDir, (relativePath) => planned.has(relativePath));
        if (left) { refused(left); continue; }
      } else {
        const done = replaceWithLink(psiDir, path.join(vaultPath, project, 'ψ'), inVault);
        if ('left' in done) { refused(done.left); continue; }
        (result.movedAside ??= []).push(done.aside);
      }
      result.symlinked.push(project);
    }
  }

  if (!dryRun && result.filesCopied > 0) commitMigrated(vaultPath, written, result);

  return result;
}

export { findPsiRepos, migrate, migratableFiles, projectMatchesTenant };
export type { MigrateOptions, MigrateResult, RepoInfo };

if (import.meta.main) {
  const { runVaultMigrateCli } = await import('./migrate-cli.ts');
  runVaultMigrateCli();
}
