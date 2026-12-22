/** #3383: vault migrate with no tenant must not sweep a private space's repos into the shared vault. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-3383-nohdr-'));
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
fs.mkdirSync(process.env.ORACLE_DATA_DIR);
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.GHQ_ROOT = path.join(root, 'ghq');
process.env.ORACLE_PRIVATE_SPACES = 'relic';

function mk(owner: string, repo: string): void {
  const d = path.join(root, 'ghq', 'github.com', owner, repo);
  fs.mkdirSync(path.join(d, 'ψ/memory/learnings'), { recursive: true });
  fs.writeFileSync(path.join(d, 'ψ/memory/learnings/n.md'), `# ${owner}\n`);
  execSync('git init -q', { cwd: d });
}
mk('vaultorg', 'vault'); mk('acme', 'a'); mk('relic', 'r');

const { setSetting } = await import('@/db/index.ts');
setSetting('vault_repo', 'vaultorg/vault');
const { migrate } = await import('@/vault/migrate.ts');

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

test('no tenant: private-space repo is skipped, not migrated', () => {
  const r = migrate({ dryRun: true });
  const projects = r.repos.map((x) => x.project);
  expect(projects).toContain('github.com/acme/a');
  expect(projects.some((p) => p.includes('relic'))).toBe(false);
  expect(r.skipped.some((s) => s.endsWith('(private space)') && s.includes('relic'))).toBe(true);
});

test('no tenant: reposFound excludes the private repo', () => {
  const r = migrate({ dryRun: true });
  expect(r.reposFound).toBe(2); // vault + acme, not relic
});
