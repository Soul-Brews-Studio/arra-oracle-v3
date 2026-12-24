/** Oracle Vault Handler — backs up ψ/ to a private GitHub repo with project-first paths. */

import fs from 'fs';
import path from 'path';
import { execFileSync, execSync } from 'child_process';
import { getSetting, setSetting, sqlite } from '../db/index.ts';
import { PRIVATE_SPACE_REFUSAL, privateSpaceOfProject } from '../middleware/private-spaces.ts';
import { detectProject } from '../server/project-detect.ts';
import { ORACLE_DATA_DIR } from '../config.ts';
import { resolveVaultPath, cleanEmptyDirs } from './discovery.ts';
import { parseGitStatus } from './git.ts';
import { planSync, replaceable } from './sync-plan.ts';
import { gitHistory } from './git-history.ts';
import { HISTORY_KEEPS, refusePrivateFiles } from './private-block.ts';
import { assertPrivateSpacesKnown } from './private-setting.ts';
import { acquireSyncLock } from './sync-lock.ts';
import { currentVaultReport, type VaultReport, type VaultState } from './report.ts';
import { ghqGet, ghqListPaths, normalizeGhqRepo } from './ghq.ts';

// Re-export sub-modules for backward compatibility
export { mapToVaultPath, ensureFrontmatterProject } from './path-mapping.ts';
export { parseGitStatus, type GitStatusCounts } from './git.ts';
export { getVaultPsiRoot } from './discovery.ts';
export { pullVault, type PullResult } from './pull.ts';

export interface InitResult { repo: string; vaultPath: string; created: boolean }

export function initVault(repo: string): InitResult {
  const normalizedRepo = normalizeGhqRepo(repo);
  let created = false;
  try {
    const existing = ghqListPaths(normalizedRepo);
    if (existing.length === 0) throw new Error('not found');
  } catch {
    ghqGet(normalizedRepo);
    created = true;
  }
  const vaultPath = resolveVaultPath(normalizedRepo);
  setSetting('vault_repo', normalizedRepo);
  setSetting('vault_enabled', 'true');

  const psiSymlink = path.join(ORACLE_DATA_DIR, 'ψ');
  const vaultPsiDir = path.join(vaultPath, 'ψ');
  if (!fs.existsSync(ORACLE_DATA_DIR)) fs.mkdirSync(ORACLE_DATA_DIR, { recursive: true });
  if (!fs.existsSync(psiSymlink) && fs.existsSync(vaultPsiDir)) {
    fs.symlinkSync(vaultPsiDir, psiSymlink);
    console.error(`[Vault] Symlink: ${psiSymlink} → ${vaultPsiDir}`);
  }

  console.error(`[Vault] Initialized: ${normalizedRepo} → ${vaultPath}`);
  return { repo: normalizedRepo, vaultPath, created };
}

export interface SyncResult {
  dryRun: boolean; added: number; modified: number; deleted: number;
  commitHash?: string; project?: string | null;
  /** Vault files left as they are, because no commit has their text or a note's row names them. */
  kept?: number;
  /** Local files not copied: a private space's, or a list that names its notes. */
  leftOut?: number;
  /** Private files the owner took out of the vault: this sync takes them out of its latest commit. `notice`: the history has them. */
  takenOut?: number; notice?: string;
}

/** Stages everything but `lists`, which stay in the work tree. True when there is something to commit. */
function stage(vaultPath: string, lists: string[]): boolean {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: vaultPath, encoding: 'utf-8', stdio: 'pipe', maxBuffer: 1 << 28 });
  git('add', '-A');
  const staged = () => git('diff', '--cached', '--name-only', '--no-renames', '-z').split('\0').filter(Boolean);
  const now = new Set(staged()); // just now, or by somebody before this sync
  const back = lists.filter((file) => now.has(file));
  if (back.length) git('reset', '-q', '--', ...back.map((file) => `:(literal)${file}`));
  return staged().length > 0;
}

export function syncVault(opts: { dryRun?: boolean; repoRoot: string }): SyncResult {
  const { dryRun = false, repoRoot } = opts;
  const repo = getSetting('vault_repo');
  if (!repo) throw new Error('Vault not initialized. Run vault:init first.');

  const vaultPath = resolveVaultPath(repo);
  const psiDir = path.join(repoRoot, 'ψ');
  if (!fs.existsSync(psiDir)) throw new Error(`ψ/ directory not found at ${psiDir}`);

  const project = detectProject(repoRoot) ?? null;
  const owner = project ? privateSpaceOfProject(project) : undefined;
  if (owner) throw new Error(PRIVATE_SPACE_REFUSAL(owner));
  assertPrivateSpacesKnown(psiDir);
  console.error(`[Vault] Project: ${project || '(universal)'}`);

  const lock = dryRun ? null : acquireSyncLock();
  try {
    const history = gitHistory(vaultPath);
    const plan = planSync(psiDir, repoRoot, vaultPath, project, history);
    const { added, modified } = plan;
    // `git add -A` takes whatever lies in the vault repo, also what this sync did not copy: asked of every file in it.
    const { lists, takenOut } = refusePrivateFiles(sqlite, vaultPath, { project, roots: [repoRoot] });
    const deletes = plan.deletes.filter((file) => !lists.includes(path.relative(vaultPath, file.path)));
    let deleted = deletes.length, kept = plan.kept + plan.deletes.length - deletes.length;
    const done = () => ({ added, modified, deleted, project, ...(kept ? { kept } : {}), ...(plan.leftOut ? { leftOut: plan.leftOut } : {}), ...(takenOut.length ? { takenOut: takenOut.length, notice: HISTORY_KEEPS } : {}) });
    if (dryRun) return { dryRun: true, ...done() };

    for (const { source, dest, content } of plan.writes) {
      if (fs.existsSync(dest) && !replaceable(history, dest)) { kept++; continue; } // written since the plan
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (content !== undefined) fs.writeFileSync(dest, content);
      else fs.copyFileSync(source, dest);
    }
    for (const { path: filePath, stopAt } of deletes) {
      if (!replaceable(history, filePath)) { deleted--; kept++; continue; }
      fs.unlinkSync(filePath);
      cleanEmptyDirs(path.dirname(filePath), stopAt);
    }
    if (kept) console.error(`[Vault] ${kept} file(s) of the vault repo were left as they are: this sync will not replace or remove the only copy of a note`);
    if (plan.leftOut) console.error(`[Vault] ${plan.leftOut} file(s) were not copied: they are a private space's, or name its notes`);

    if (takenOut.length) console.error(`[Vault] ${takenOut.length} file(s) of a private space were taken out of the vault. ${HISTORY_KEEPS}`);

    if (!stage(vaultPath, lists)) return { dryRun: true, ...done() };

    const now = new Date();
    const ts = now.toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
    const parts: string[] = [];
    if (added) parts.push(`+${added}`);
    if (modified) parts.push(`~${modified}`);
    if (deleted) parts.push(`-${deleted}`);
    const summary = parts.length ? ` (${parts.join(', ')})` : '';
    const projectTag = project ? ` [${project}]` : '';

    execSync(`git commit -m "vault sync: ${ts}${summary}${projectTag}"`, { cwd: vaultPath, stdio: 'pipe' });
    const commitHash = execSync('git rev-parse --short HEAD', { cwd: vaultPath, encoding: 'utf-8' }).trim();
    execSync('git push', { cwd: vaultPath, stdio: 'pipe' });
    setSetting('vault_last_sync', String(now.getTime()));

    console.error(`[Vault] Synced: +${added} ~${modified} -${deleted} (${commitHash})`);
    return { dryRun: false, commitHash, ...done() };
  } finally {
    lock?.release();
  }
}

export interface VaultStatusResult {
  enabled: boolean; repo: string | null; lastSync: string | null; vaultPath: string | null;
  pending?: { added: number; modified: number; deleted: number; total: number };
  /** #2856: why `vaultPath` is what it is; the same report /api/settings and /api/stats give. */
  state: VaultState; source: VaultReport['source']; error?: string;
}

export function vaultStatus(repoRoot: string): VaultStatusResult {
  const report = currentVaultReport();
  const lastSyncMs = getSetting('vault_last_sync');
  const lastSync = lastSyncMs ? new Date(Number(lastSyncMs)).toISOString() : null;
  const head = { enabled: report.enabled, repo: report.repo, lastSync, vaultPath: report.path, state: report.state, source: report.source, ...(report.error ? { error: report.error } : {}) };
  if (!report.path) return head;

  let pending = { added: 0, modified: 0, deleted: 0, total: 0 };
  try {
    const status = execSync('git status --porcelain', { cwd: report.path, encoding: 'utf-8' }).trim();
    const counts = parseGitStatus(status);
    pending = { ...counts, total: counts.added + counts.modified + counts.deleted };
  } catch { /* git status failed */ }

  return { ...head, pending };
}
