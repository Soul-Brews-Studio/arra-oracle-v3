/** Thin, synchronous git calls for vault work. Never forces, never rewrites history. */

export interface GitResult { ok: boolean; out: string; err: string; code: number }

export function git(cwd: string, args: string[], timeoutMs = 60_000): GitResult {
  const proc = Bun.spawnSync(['git', '-C', cwd, ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: timeoutMs,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return {
    ok: proc.exitCode === 0,
    out: proc.stdout.toString().trim(),
    err: proc.stderr.toString().trim(),
    code: proc.exitCode ?? -1,
  };
}

export function gitOrThrow(cwd: string, args: string[], timeoutMs?: number): string {
  const r = git(cwd, args, timeoutMs);
  if (!r.ok) throw new Error(`git ${args[0]} failed in ${cwd}: ${r.err || r.out || `exit ${r.code}`}`);
  return r.out;
}

/** Top level of the git work tree holding `dir`, or null. */
export function repoTop(dir: string): string | null {
  const r = git(dir, ['rev-parse', '--show-toplevel']);
  return r.ok ? r.out : null;
}

export function headSha(dir: string): string | null {
  const r = git(dir, ['rev-parse', 'HEAD']);
  return r.ok ? r.out : null;
}

export function hasRemote(dir: string): boolean {
  const r = git(dir, ['remote']);
  return r.ok && r.out.length > 0;
}

export function hasUpstream(dir: string): boolean {
  return git(dir, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']).ok;
}

export function isDirty(dir: string): boolean {
  const r = git(dir, ['status', '--porcelain']);
  return r.ok && r.out.length > 0;
}

/** git without holding the server thread: Bun.spawnSync blocks every request while `git status` walks a big vault. */
export async function gitAsync(cwd: string, args: string[], timeoutMs = 10_000): Promise<GitResult> {
  const proc = Bun.spawn(['git', '-C', cwd, ...args], {
    stdout: 'pipe', stderr: 'pipe', timeout: timeoutMs, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { ok: code === 0, out: out.trim(), err: err.trim(), code };
}

/** HEAD sha, dirty flag and last commit time of one vault, read off the thread (GET /api/arra/status, topology). */
export async function vaultGit(dir: string): Promise<{ sha: string | null; dirty: boolean | null; committedAt: string | null }> {
  const [head, status, last] = await Promise.all([
    gitAsync(dir, ['rev-parse', 'HEAD']),
    gitAsync(dir, ['status', '--porcelain']),
    gitAsync(dir, ['log', '-1', '--format=%cI']),
  ]);
  return { sha: head.ok ? head.out : null, dirty: status.ok ? status.out.length > 0 : null, committedAt: last.ok ? last.out || null : null };
}
