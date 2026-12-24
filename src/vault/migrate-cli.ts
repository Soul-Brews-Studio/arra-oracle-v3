import fs from 'fs';
import { detectProject } from '../server/project-detect.ts';
import { sqlite } from '../db/index.ts';
import { findPsiRepos, migrate, migratableFiles } from './migrate.ts';
import { orSayWhich } from './private-block.ts';
import { assertPrivateListSet } from './private-setting.ts';

export function runVaultMigrateCli(args = process.argv.slice(2)): void {
  if (args.includes('--list')) {
    const repos = findPsiRepos();
    console.log(`Found ${repos.length} repos with ψ/ directories:\n`);
    for (const { repoPath, psiDir } of repos) {
      const project = detectProject(repoPath) ?? '(unknown)';
      const isSymlink = fs.lstatSync(psiDir).isSymbolicLink();
      if (isSymlink) console.log(`  ${project} ✓ symlinked`);
      else console.log(`  ${project} (${migratableFiles(psiDir, repoPath).length} files) ← local`);
      console.log(`    ${repoPath}`);
    }
    return;
  }

  assertPrivateListSet(sqlite);
  const dryRun = args.includes('--dry-run');
  const symlink = args.includes('--symlink');
  if (dryRun) console.error('[Vault] DRY RUN — no files will be copied\n');
  if (symlink) console.error('[Vault] SYMLINK MODE — local ψ/ will be replaced with symlinks\n');
  console.log(JSON.stringify(orSayWhich(() => migrate({ dryRun, symlink })), null, 2));
}
