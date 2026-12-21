/** #3383 guard: an explicit tenantId naming a private space still syncs that space only. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-3383-named-'));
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

test('tenantId relic syncs relic only', () => {
  const r = migrate({ dryRun: true, tenantId: 'relic' });
  expect(r.repos.map((x) => x.project)).toEqual(['github.com/relic/r']);
  expect(r.reposFound).toBe(1);
});
