/** #3388: vault sync commits only the paths it wrote, not whatever else is dirty or staged in the vault repo. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, execSync } from 'child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-3388-stage-'));
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
fs.mkdirSync(process.env.ORACLE_DATA_DIR);
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.GHQ_ROOT = path.join(root, 'ghq');
const ghqDir = (owner: string, repo: string) => path.join(root, 'ghq', 'github.com', owner, repo);
function mk(owner: string, repo: string): string {
  const d = ghqDir(owner, repo);
  fs.mkdirSync(path.join(d, 'ψ/memory/learnings'), { recursive: true });
  fs.writeFileSync(path.join(d, 'ψ/memory/learnings/n.md'), `# ${owner}\n`);
  execSync('git init -q', { cwd: d });
  return d;
}
const vault = mk('vaultorg', 'vault');
mk('acme', 'a');
const git = (...a: string[]) => execFileSync('git', a, { cwd: vault, encoding: 'utf-8' });
git('config', 'user.email', 't@example.com'); git('config', 'user.name', 't');
git('add', '.'); git('commit', '-q', '-m', 'base');
fs.writeFileSync(path.join(vault, 'stray-untracked.txt'), 'x');
fs.writeFileSync(path.join(vault, 'staged-other.txt'), 'y');
git('add', 'staged-other.txt');

const { setSetting } = await import('@/db/index.ts');
setSetting('vault_repo', 'vaultorg/vault');
const { migrate } = await import('@/vault/migrate.ts');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

test('the sync commit holds only the synced files; strays stay untouched', () => {
  const r = migrate({ dryRun: false, tenantId: 'acme' });
  expect(r.filesCopied).toBeGreaterThan(0);
  const committed = git('show', '--name-only', '--pretty=format:', 'HEAD').split('\n').filter(Boolean);
  expect(git('log', '-1', '--format=%s')).toStartWith('vault migrate:');
  expect(committed.length).toBe(r.filesCopied);
  expect(committed.some((f) => f.includes('stray') || f.includes('staged-other'))).toBe(false);
  const status = git('status', '--porcelain');
  expect(status).toContain('?? stray-untracked.txt');
  expect(status).toContain('A  staged-other.txt');
});
