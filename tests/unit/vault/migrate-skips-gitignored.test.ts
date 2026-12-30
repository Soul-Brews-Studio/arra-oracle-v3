/** #3388: a synced file the vault's .gitignore covers is skipped; the rest still commits. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, execSync } from 'child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-3388-ign-'));
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
fs.mkdirSync(process.env.ORACLE_DATA_DIR);
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.GHQ_ROOT = path.join(root, 'ghq');
const ghqDir = (owner: string, repo: string) => path.join(root, 'ghq', 'github.com', owner, repo);
function mk(owner: string, repo: string): string {
  const d = ghqDir(owner, repo);
  fs.mkdirSync(path.join(d, 'ψ/memory/learnings'), { recursive: true });
  fs.writeFileSync(path.join(d, 'ψ/memory/learnings/n.md'), `# ${owner}\n`);
  fs.writeFileSync(path.join(d, 'ψ/memory/learnings/.DS_Store'), 'junk');
  execSync('git init -q', { cwd: d });
  return d;
}
const vault = mk('vaultorg', 'vault');
mk('acme', 'a');
fs.writeFileSync(path.join(vault, '.gitignore'), '.DS_Store\n');
const git = (...a: string[]) => execFileSync('git', a, { cwd: vault, encoding: 'utf-8' });
git('config', 'user.email', 't@example.com'); git('config', 'user.name', 't');
git('add', '.gitignore'); git('commit', '-q', '-m', 'base');

const { setSetting } = await import('@/db/index.ts');
setSetting('vault_repo', 'vaultorg/vault');
const { migrate } = await import('@/vault/migrate.ts');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

test('an ignored file does not abort the commit of the others', () => {
  migrate({ dryRun: false, tenantId: 'acme' });
  expect(git('log', '-1', '--format=%s')).toStartWith('vault migrate:');
  const committed = git('-c', 'core.quotepath=off', 'show', '--name-only', '--pretty=format:', 'HEAD').split('\n').filter(Boolean);
  expect(committed.some((f) => f.endsWith('n.md'))).toBe(true);
  expect(committed.some((f) => f.includes('.DS_Store'))).toBe(false);
  expect(git('diff', '--cached', '--name-only').trim()).toBe('');
});
