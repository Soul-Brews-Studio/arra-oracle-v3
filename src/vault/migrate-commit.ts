/** The one commit of a vault migrate: the paths it wrote, nothing else that is dirty or staged in the vault repo. */
import { execFileSync } from 'child_process';

export function commitMigrated(vaultPath: string, written: string[], result: { filesCopied: number; repos: Array<{ project: string }> }): void {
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
