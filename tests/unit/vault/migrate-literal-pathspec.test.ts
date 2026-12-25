/** #3388: a synced file named with a glob character commits only itself, not its dirty neighbours. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, execSync } from 'child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-3388-glob-'));
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
fs.mkdirSync(process.env.ORACLE_DATA_DIR);
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.GHQ_ROOT = path.join(root, 'ghq');
const ghqDir = (owner: string, repo: string) => path.join(root, 'ghq', 'github.com', owner, repo);
const vault = ghqDir('vaultorg', 'vault');
const acme = ghqDir('acme', 'a');
fs.mkdirSync(path.join(vault, 'ψ/active'), { recursive: true });
fs.mkdirSync(path.join(acme, 'ψ/active'), { recursive: true });
fs.writeFileSync(path.join(acme, 'ψ/active/*.md'), '# star\n');
execSync('git init -q', { cwd: acme });
execSync('git init -q', { cwd: vault });
const git = (...a: string[]) => execFileSync('git', a, { cwd: vault, encoding: 'utf-8' });
git('config', 'user.email', 't@example.com'); git('config', 'user.name', 't');
fs.writeFileSync(path.join(vault, 'README'), 'x');
git('add', 'README'); git('commit', '-q', '-m', 'base');
fs.writeFileSync(path.join(vault, 'ψ/active/other.md'), 'someone else, uncommitted');

const { setSetting } = await import('@/db/index.ts');
setSetting('vault_repo', 'vaultorg/vault');
const { migrate } = await import('@/vault/migrate.ts');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

test('a glob-named file does not drag in unrelated files', () => {
  migrate({ dryRun: false, tenantId: 'acme' });
  expect(git('log', '-1', '--format=%s')).toStartWith('vault migrate:');
  const committed = git('-c', 'core.quotepath=off', 'show', '--name-only', '--pretty=format:', 'HEAD').split('\n').filter(Boolean);
  expect(committed).toEqual(['ψ/active/*.md']);
  expect(git('-c', 'core.quotepath=off', 'status', '--porcelain', '-uall')).toContain('other.md');
  expect(git('diff', '--cached', '--name-only').trim()).toBe('');
});
