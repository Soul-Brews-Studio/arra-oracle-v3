/**
 * `oracle-vault pull`: the vault's files for this project, copied into the local ψ.
 *
 * While the vault holds files of a private space nothing is pulled (private-block.ts). They would come back under their old name:
 * no row says whose they are any more, so the next index run would store the text for everybody. And a local
 * file is written over only when a commit of the vault has its text: an edit that was never synced stays.
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getSetting, sqlite } from '../db/index.ts';
import { detectProject } from '../server/project-detect.ts';
import { resolveVaultPath, walkFiles } from './discovery.ts';
import { gitHistory, type GitHistory } from './git-history.ts';
import { UNIVERSAL_CATEGORIES, ensureFrontmatterProject } from './path-mapping.ts';
import { withoutPrivateFiles } from './private-copies.ts';
import { refusePrivateFiles } from './private-block.ts';
import { assertPrivateSpacesKnown } from './private-setting.ts';
import { sameFile } from './sync-plan.ts';

export interface PullResult {
  files: number; project: string;
  /** Local files left as they are: the vault never had their text. */
  kept?: number;
  /** Vault files not copied: a private space's, or a list that names its notes. */
  leftOut?: number;
}

/** Does the vault have this local file's text, as it is or with the `project:` line a sync adds? */
function vaultHas(history: GitHistory, local: Buffer, theirs: Buffer, project: string): boolean {
  const synced = ensureFrontmatterProject(local.toString('utf-8'), project);
  return theirs.equals(local) || theirs.toString('utf-8') === synced || history.holds(local) || history.holds(synced);
}

export function pullVault(opts: { repoRoot: string }): PullResult {
  const { repoRoot } = opts;
  const repo = getSetting('vault_repo');
  if (!repo) throw new Error('Vault not initialized. Run vault:init first.');

  const vaultPath = resolveVaultPath(repo);
  const project = detectProject(repoRoot) ?? null;
  if (!project) throw new Error('Cannot detect project from repoRoot. Pull requires project context.');
  assertPrivateSpacesKnown(path.join(repoRoot, 'ψ'));

  const asked = { project, roots: [repoRoot] };
  refusePrivateFiles(sqlite, vaultPath, asked); // before: a pull may make a merge commit
  try { execSync('git pull', { cwd: vaultPath, stdio: 'pipe' }); }
  catch { console.error('[Vault] git pull failed — continuing with local vault state'); }

  refusePrivateFiles(sqlite, vaultPath, asked); // after: what came from the remote

  const projectDir = path.join(vaultPath, project);
  const found = [
    ...walkFiles(path.join(projectDir, 'ψ'), projectDir),
    ...UNIVERSAL_CATEGORIES.flatMap((category) => walkFiles(path.join(vaultPath, category), vaultPath)),
  ].filter(({ relativePath }) => path.basename(relativePath) !== '.gitkeep');
  const files = withoutPrivateFiles(sqlite, found, { project, roots: [repoRoot] });

  const history = gitHistory(vaultPath);
  let fileCount = 0, kept = 0;
  for (const { relativePath, fullPath } of files) {
    const localDest = path.join(repoRoot, relativePath);
    if (sameFile(fullPath, localDest)) continue; // the local ψ is a link into the vault
    if (fs.existsSync(localDest) && !vaultHas(history, fs.readFileSync(localDest), fs.readFileSync(fullPath), project)) { kept++; continue; }
    fs.mkdirSync(path.dirname(localDest), { recursive: true });
    fs.copyFileSync(fullPath, localDest);
    fileCount++;
  }
  const leftOut = found.length - files.length;
  console.error(`[Vault] Pulled ${fileCount} files for ${project}`);
  if (kept) console.error(`[Vault] ${kept} local file(s) were left as they are: the vault never had their text`);
  if (leftOut) console.error(`[Vault] ${leftOut} file(s) of the vault were not copied: they are a private space's, or name its notes`);
  return { files: fileCount, project, ...(kept ? { kept } : {}), ...(leftOut ? { leftOut } : {}) };
}
