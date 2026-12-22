/** Oracle Vault Migration Tool — copies ghq ψ/ knowledge into a central vault. */

import fs from 'fs';
import path from 'path';
import { execFileSync, execSync } from 'child_process';
import { getSetting } from '../db/index.ts';
import { detectProject } from '../server/project-detect.ts';
import { belongsInVault, ensureFrontmatterProject, isProjectCategory, mapToVaultPath } from './path-mapping.ts';
import { walkFiles } from './discovery.ts';
import { ghqListPaths } from './ghq.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';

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
function migratableFiles(psiDir: string, repoPath: string): Array<{ relativePath: string; fullPath: string }> {
  return walkFiles(psiDir, repoPath).filter(
    ({ relativePath }) => path.basename(relativePath) !== '.gitkeep' && belongsInVault(relativePath),
  );
}

function sameFileContent(dest: string, source: string, content?: string): boolean {
  if (!fs.existsSync(dest)) return false;
  if (content !== undefined) return fs.readFileSync(dest, 'utf-8') === content;
  return fs.readFileSync(dest).equals(fs.readFileSync(source));
}

interface RepoInfo { repoPath: string; project: string; fileCount: number }
interface MigrateOptions { dryRun: boolean; symlink?: boolean; tenantId?: string }
interface MigrateResult {
  reposFound: number;
  filesCopied: number;
  repos: RepoInfo[];
  skipped: string[];
  symlinked: string[];
}

function projectMatchesTenant(project: string, tenantId: string): boolean {
  const tenant = tenantId.trim().toLowerCase();
  const normalizedProject = project.trim().toLowerCase();
  if (!tenant) return true;
  if (normalizedProject === tenant) return true;
  return normalizedProject.split(/[\\/]+/).filter(Boolean).includes(tenant);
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
  const result: MigrateResult = {
    reposFound: tenantId ? 0 : psiRepos.length,
    filesCopied: 0,
    repos: [],
    skipped: [],
    symlinked: [],
  };
  const vaultRealPath = fs.realpathSync(vaultPath);
  const written: string[] = []; // #3388: only these paths are staged, never `git add -A`

  for (const { repoPath, psiDir } of psiRepos) {
    const project = detectProject(repoPath) ?? null;
    if (!project) {
      if (!tenantId) result.skipped.push(`${repoPath} (cannot detect project)`);
      continue;
    }
    if (tenantId && !projectMatchesTenant(project, tenantId)) continue;
    // #3383: the vault is shared; a repo matching ANY private space (other than the caller's own exact id) is never swept in.
    if ([...privateSpaces()].some((id) => id !== tenantId?.toLowerCase() && projectMatchesTenant(project, id))) {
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

    const files = migratableFiles(psiDir, repoPath);
    let fileCount = 0;
    for (const { relativePath, fullPath } of files) {
      const vaultRelPath = mapToVaultPath(relativePath, project);
      const dest = path.join(vaultPath, vaultRelPath);
      const content = fullPath.endsWith('.md') && isProjectCategory(relativePath)
        ? ensureFrontmatterProject(fs.readFileSync(fullPath, 'utf-8'), project)
        : undefined;

      if (sameFileContent(dest, fullPath, content)) continue;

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
      const vaultPsiDir = path.join(vaultPath, project, 'ψ');
      if (!dryRun) {
        fs.mkdirSync(vaultPsiDir, { recursive: true });
        fs.rmSync(psiDir, { recursive: true });
        fs.symlinkSync(vaultPsiDir, psiDir);
      }
      result.symlinked.push(project);
    }
  }

  if (!dryRun && result.filesCopied > 0) {
    try {
      // Paths go through stdin (NUL separated), so a big sync cannot overflow the argument limit.
      const spec = `${written.join('\0')}\0`;
      const git = (args: string[], input?: string, literal = true) =>
        // literal pathspecs: a file named `*` or `[x]` must not match its neighbours (check-ignore rejects the magic)
        execFileSync('git', args, { cwd: vaultPath, encoding: 'utf-8', stdio: 'pipe', input, env: literal ? { ...process.env, GIT_LITERAL_PATHSPECS: '1' } : process.env });
      const pathspec = ['--pathspec-from-file=-', '--pathspec-file-nul'];
      // The vault's .gitignore wins: `git add <ignored path>` exits 1 and would strand the rest of the sync.
      let ignored = new Set<string>();
      if (written.length) {
        try {
          ignored = new Set(git(['check-ignore', '-z', '--stdin'], spec, false).split('\0').filter(Boolean));
        } catch (e: any) {
          if (e?.status !== 1) throw e; // exit 1 = nothing ignored
        }
      }
      const addable = written.filter((f) => !ignored.has(f));
      if (addable.length) git(['add', ...pathspec], `${addable.join('\0')}\0`);
      // git may spell a path differently (core.ignorecase, precomposed unicode): compare normalised.
      let foldCase = false;
      try { foldCase = git(['config', '--get', 'core.ignorecase']).trim() === 'true'; } catch { /* unset */ }
      const norm = (f: string) => (foldCase ? f.normalize('NFC').toLowerCase() : f.normalize('NFC'));
      const ours = new Set(addable.map(norm));
      const staged = addable.length ? git(['diff', '--cached', '--name-only', '-z']).split('\0').filter((f) => f && ours.has(norm(f))) : [];
      const status = staged.length > 0;

      if (status) {
        const projectList = result.repos.map((r) => r.project).join(', ');
        // `commit -- <paths>` commits only what the sync wrote, even if the vault index holds other staged work.
        git(['commit', '-m', `vault migrate: ${result.repos.length} repos (${result.filesCopied} files)\n\nProjects: ${projectList}`, '--only', ...pathspec], `${staged.join('\0')}\0`);
        git(['push']);
        console.error('[Vault] Migration committed and pushed');
      }
    } catch (e) {
      console.error('[Vault] Git commit/push failed:', e instanceof Error ? e.message : e);
    }
  }

  return result;
}

export { findPsiRepos, migrate, migratableFiles, projectMatchesTenant };
export type { MigrateOptions, MigrateResult, RepoInfo };

if (import.meta.main) {
  const { runVaultMigrateCli } = await import('./migrate-cli.ts');
  runVaultMigrateCli();
}
