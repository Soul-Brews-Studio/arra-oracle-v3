/** Where the checkouts of projects lie, for a read by path (GET /api/file, GET /api/read, oracle_read). */

/**
 * GHQ_ROOT, else what `ghq` says. On a machine without `ghq`: the folder above `github.com/<owner>/<repo>` when the notes root is itself such a checkout. A notes root that is
 * none (a data folder) says nothing about the folders above it: then it stands for itself, so that a read is never bound by the whole disk.
 */
export function ghqRootFor(repoRoot: string): string {
  if (process.env.GHQ_ROOT) return process.env.GHQ_ROOT;
  let said = '';
  try { said = Bun.spawnSync(['ghq', 'root'], { env: process.env }).stdout.toString().trim(); } catch { /* no ghq here */ }
  return said || (repoRoot.match(/^(.+?)\/(?:github\.com|gitlab\.com|bitbucket\.org)\//)?.[1] ?? repoRoot);
}
