import { execFileSync } from 'child_process';
import { readdirSync, statSync } from 'fs';
import { join } from 'path';

const SAFE_REPO = /^[A-Za-z0-9][A-Za-z0-9._/-]*[A-Za-z0-9]$/;

export function normalizeGhqRepo(repo: string): string {
  const normalized = String(repo ?? '').trim();
  if (
    !normalized ||
    normalized.startsWith('/') ||
    normalized.split('/').some((part) => part === '..' || part === '') ||
    !SAFE_REPO.test(normalized)
  ) {
    throw new Error('Vault repo must be a ghq-style owner/repo path');
  }
  return normalized;
}

export function ghqListPaths(repo?: string): string[] {
  const args = repo ? ['list', '-p', normalizeGhqRepo(repo)] : ['list', '-p'];
  const output = execFileSync('ghq', args, { encoding: 'utf-8' }).trim();
  return output ? output.split('\n').map((line) => line.trim()).filter(Boolean) : [];
}

export function ghqGet(repo: string): void {
  execFileSync('ghq', ['get', normalizeGhqRepo(repo)], { encoding: 'utf-8', stdio: 'pipe' });
}

let cachedRoots: string[] | null = null;

/** `ghq root --all`, read once per process (a few ms). */
export function ghqRoots(): string[] {
  if (!cachedRoots) {
    const output = execFileSync('ghq', ['root', '--all'], { encoding: 'utf-8' }).trim();
    cachedRoots = output ? output.split('\n').map((line) => line.trim()).filter(Boolean) : [];
  }
  return cachedRoots;
}

function dirsIn(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() || d.isSymbolicLink()).map((d) => d.name);
  } catch {
    return [];
  }
}

const isDir = (p: string) => { try { return statSync(p).isDirectory(); } catch { return false; } };

/**
 * Where ghq keeps `repo` (host/owner/repo, owner/repo or repo), found by looking at <root>/<host>/<owner>/<repo>
 * directly. `ghq list -p <repo>` walked every repository under the root on each call: 2.4-6.6 s on a 1,492-repo
 * tree, on the server thread, for /api/settings, vault status and every vault lookup (2026-12-07). Exact names only.
 */
export function ghqFindLocal(repo: string, roots: string[] = ghqRoots()): string | null {
  const parts = normalizeGhqRepo(repo).split('/');
  for (const root of roots) {
    if (parts.length >= 3) {
      const p = join(root, ...parts);
      if (isDir(p)) return p;
      continue;
    }
    const hosts = dirsIn(root).sort((a, b) => Number(b === 'github.com') - Number(a === 'github.com'));
    for (const host of hosts) {
      if (parts.length === 2) {
        const p = join(root, host, parts[0], parts[1]);
        if (isDir(p)) return p;
      } else {
        for (const owner of dirsIn(join(root, host))) {
          const p = join(root, host, owner, parts[0]);
          if (isDir(p)) return p;
        }
      }
    }
  }
  return null;
}
