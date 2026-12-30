/**
 * Builds the write/delete plan for a vault sync, and refuses to build one that syncs a repo
 * into itself.
 *
 * `resolveVaultPath()` is a **ghq query**, not a path resolver: it returns the repository ROOT
 * for `owner/repo`. So setting `vault_repo` to the repo you are working in resolves the vault to
 * that same checkout, and `mapToVaultPath` then appends `<project>/ψ/…` beneath it. The sync
 * would copy the whole of `ψ/` into a nested `<repo>/<project>/ψ/` tree, and `syncVault` would
 * follow that with `git add -A`, `git commit` and `git push` (handler.ts) **in the working
 * repository** — sweeping up any unrelated uncommitted state and pushing it.
 *
 * `.gitignore`'s `ψ/` pattern matches at any depth, so the copied tree is invisible to
 * `git status` and would accumulate silently. That is what makes this worth a hard failure
 * rather than a warning: the destructive part is the commit-and-push, and the evidence that
 * something went wrong is hidden by design.
 *
 * `migrate.ts` has a superficially similar check, but it exists to *exclude* the vault repo from
 * a migration source list — it does not detect this case.
 */
import fs from 'fs';
import path from 'path';
import { sqlite } from '../db/index.ts';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { withoutPrivateFiles, writtenBy } from './private-copies.ts';
import { gitHistory, type GitHistory } from './git-history.ts';
import { walkFiles } from './discovery.ts';
import { mapToVaultPath, ensureFrontmatterProject, isProjectCategory } from './path-mapping.ts';

export type SyncWriteOp = { source: string; dest: string; content?: string };
export type SyncDeleteOp = { path: string; stopAt: string };
export type SyncPlan = {
  writes: SyncWriteOp[];
  deletes: SyncDeleteOp[];
  added: number;
  modified: number;
  deleted: number;
  /** Vault files left as they are: the only copy of their text, or a note a tool wrote into the vault itself. */
  kept: number;
  /** Local files that are not copied: a private space's, or a list that names them. */
  leftOut: number;
};

/** True when `candidate` resolves to `dir` itself or anything beneath it. */
function isInside(dir: string, candidate: string): boolean {
  const rel = path.relative(path.resolve(dir), path.resolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Refuse a vault that is the source repository, or contains it. Either direction means the sync
 * would write into the tree it is reading from and then commit and push that tree.
 */
export function assertVaultIsNotSelf(vaultPath: string, repoRoot: string): void {
  if (!isInside(vaultPath, repoRoot) && !isInside(repoRoot, vaultPath)) return;
  throw new Error(
    `Refusing to sync a repository into itself.\n` +
      `  vault path = ${vaultPath}\n` +
      `  source repo = ${repoRoot}\n` +
      `vault_repo resolves through ghq to a repository ROOT, so pointing it at this checkout ` +
      `would copy ψ/ into a nested tree here and then run 'git add -A', 'git commit' and ` +
      `'git push' in this repository. Point vault_repo at a separate vault repository.`,
  );
}

export function sameFileContent(dest: string, source: string, content?: string): boolean {
  if (!fs.existsSync(dest)) return false;
  if (content !== undefined) return fs.readFileSync(dest, 'utf-8') === content;
  return fs.readFileSync(dest).equals(fs.readFileSync(source));
}

/** One file under two names: a ψ, or a folder in it, may be a link into the vault. */
export function sameFile(a: string, b: string): boolean {
  try {
    const one = fs.statSync(a), two = fs.statSync(b);
    return one.dev === two.dev && one.ino === two.ino;
  } catch { return false; }
}

/** May a vault file be written over or removed? Only when a commit has its bytes. Asked again right before the act. */
export const replaceable = (history: GitHistory, file: string): boolean => {
  try { return history.holds(fs.readFileSync(file)); } catch { return false; }
};

export function planSync(
  psiDir: string,
  repoRoot: string,
  vaultPath: string,
  project: string | null,
  history: GitHistory = gitHistory(vaultPath),
): SyncPlan {
  assertVaultIsNotSelf(vaultPath, repoRoot);

  const walked = walkFiles(psiDir, repoRoot);
  const diskFiles = withoutPrivateFiles(sqlite, walked, { project, roots: [repoRoot] });
  const vaultDestPaths = new Set<string>();
  const writes: SyncWriteOp[] = [];
  const deletes: SyncDeleteOp[] = [];
  let added = 0;
  let modified = 0;
  let kept = 0;

  const vaultProjectDir = project ? path.join(vaultPath, project, 'ψ') : null;
  const inVault = vaultProjectDir && fs.existsSync(vaultProjectDir) ? walkFiles(vaultProjectDir, vaultPath) : [];
  // oracle_learn writes into the vault when there is one: such a note was never in the local ψ, and its row names it here.
  const live = writtenBy(sqlite, DEFAULT_TENANT_ID, inVault.map((file) => file.relativePath.replaceAll(path.sep, '/')));

  for (const { relativePath, fullPath } of diskFiles) {
    const vaultRelPath = mapToVaultPath(relativePath, project);
    vaultDestPaths.add(vaultRelPath);
    const dest = path.join(vaultPath, vaultRelPath);
    if (sameFile(dest, fullPath)) continue;
    const content = project && fullPath.endsWith('.md') && isProjectCategory(relativePath)
      ? ensureFrontmatterProject(fs.readFileSync(fullPath, 'utf-8'), project)
      : undefined;

    if (sameFileContent(dest, fullPath, content)) continue;
    if (!fs.existsSync(dest)) added++;
    else if (live.has(vaultRelPath) || !replaceable(history, dest)) { kept++; continue; }
    else modified++;
    writes.push({ source: fullPath, dest, content });
  }

  // Clean up vault files that no longer exist locally
  for (const { relativePath: vr, fullPath: vf } of inVault) {
    if (vaultDestPaths.has(vr)) continue;
    const psiPath = vr.replaceAll(path.sep, '/').slice(project!.length + 1);
    // The vault's file IS the local one, seen through a link: never touched. Nothing is said about it either.
    if (sameFile(vf, path.join(repoRoot, psiPath))) continue;
    // Nothing says whose a handoff is or where it was written, and a note's own row says it lives here.
    if (live.has(vr) || psiPath.startsWith('ψ/inbox/handoff/') || !replaceable(history, vf)) { kept++; continue; }
    deletes.push({ path: vf, stopAt: path.join(vaultPath, project!) });
  }
  return { writes, deletes, added, modified, deleted: deletes.length, kept, leftOut: walked.length - diskFiles.length };
}
