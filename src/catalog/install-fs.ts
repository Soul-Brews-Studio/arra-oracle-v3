/** The folder side of installing (split out of install.ts): where plugins live, setting a folder aside, cloning a repo. */
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const REF = /^[A-Za-z0-9_.][A-Za-z0-9_./-]{0,99}$/;

export type Fail = { ok: false; status: 400 | 404 | 409 | 502; error: string; dependents?: string[] };

export function installDir(): string {
  return process.env.MAW_PLUGINS_DIR || join(homedir(), '.maw', 'plugins');
}

export const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

/** Move a folder to <install dir>/.removed/<label>-<time>: nothing is ever deleted. */
export function putAside(path: string, label: string): string {
  const removed = join(installDir(), '.removed');
  mkdirSync(removed, { recursive: true });
  const to = join(removed, `${label}-${stamp()}`);
  let n = 0;
  let target = to;
  while (existsSync(target)) target = `${to}-${++n}`;
  renameSync(path, target);
  return target;
}

let clones = 0;
/** `git clone --depth 1` of a GitHub URL into a fresh `.installing-*` folder of the install dir. */
export async function cloneRepo(url: string, ref?: string): Promise<{ ok: true; tmp: string } | Fail> {
  const root = installDir();
  mkdirSync(root, { recursive: true });
  const tmp = join(root, `.installing-${stamp()}-${++clones}`);
  const args = ['git', 'clone', '--depth', '1', ...(ref ? ['--branch', ref] : []), '--', url, tmp];
  const proc = Bun.spawn(args, { stdout: 'ignore', stderr: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  const timer = setTimeout(() => proc.kill(), 120_000);
  const code = await proc.exited;
  clearTimeout(timer);
  if (code === 0) return { ok: true, tmp };
  const why = (await new Response(proc.stderr).text()).trim().split('\n').pop() ?? '';
  if (existsSync(tmp)) putAside(tmp, 'failed-clone');
  return { ok: false, status: 502, error: `git clone ${url} failed: ${why || `exit ${code}`}` };
}
