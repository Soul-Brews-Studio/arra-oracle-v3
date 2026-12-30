// The vault repo is pushed: a sync and a migrate build a copy with no file of a private space in it, by folder, by row and
// by trace, and a repo that already holds one is refused before anything is committed.
import { beforeAll, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, root, seed } from '@tests/_support/note-writers-kit.ts';
import '@tests/_support/space-notes-kit.ts';

const ghq = process.env.GHQ_ROOT!;
const repo = path.join(ghq, 'github.com/acme/notes'), vault = path.join(ghq, 'github.com/acme/vault');
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf-8', stdio: 'pipe' });
const put = (base: string, rel: string, text: string) => { const file = path.join(base, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const tree = () => (fs.readdirSync(vault, { recursive: true }) as string[]).filter((file) => file.endsWith('.md')).join('\n');

beforeAll(() => {
  for (const dir of [repo, vault]) { fs.mkdirSync(dir, { recursive: true }); git(dir, 'init', '-q'); git(dir, 'config', 'user.email', 't@example.com'); git(dir, 'config', 'user.name', 't'); }
  put(vault, 'README.md', 'vault\n');
  git(vault, 'add', '.'); git(vault, 'commit', '-q', '-m', 'base');
  const bare = path.join(root, 'vault.git');
  git(root, 'init', '-q', '--bare', bare); git(vault, 'remote', 'add', 'origin', bare); git(vault, 'push', '-q', '-u', 'origin', 'HEAD');
  put(repo, 'ψ/memory/learnings/2026-12-01_open.md', 'open note\n');
  put(repo, 'ψ/memory/learnings/2026-12-01_secretrow.md', 'secret\n');
  put(repo, 'ψ/memory/learnings/2026-12-01_trace-secret.md', 'secret\n');
  put(repo, 'ψ/tenants/relic/memory/learnings/2026-12-01_ab.md', 'secret\n');
  put(repo, 'ψ/tenants/relic/inbox/handoff/2026-12-01_ab.md', 'secret\n');
  seed({ id: 'learning_2026-12-01_secretrow', sourceFile: 'ψ/memory/learnings/2026-12-01_secretrow.md', createdBy: 'oracle_learn' });
  dbMod.sqlite.exec("UPDATE oracle_documents SET tenant_id = 'relic'");
  dbMod.db.insert(dbMod.traceLog).values({ traceId: 't', tenantId: 'relic', query: 'q', foundLearnings: '["ψ/memory/learnings/2026-12-01_trace-secret.md"]', createdAt: 1, updatedAt: 1 }).run();
  dbMod.setSetting('vault_repo', 'acme/vault');
});

test('a migrate copies the open note only', async () => {
  const { migrate } = await import('@/vault/migrate.ts');
  migrate({ dryRun: false });
  expect(tree()).toContain('2026-12-01_open.md');
  expect(tree()).not.toMatch(/secret|tenants/);
});

test('a sync copies and pushes the open note only', async () => {
  const { syncVault } = await import('@/vault/handler.ts');
  put(repo, 'ψ/memory/learnings/2026-12-02_open.md', 'another\n');
  syncVault({ repoRoot: repo });
  expect(tree()).toContain('2026-12-02_open.md');
  expect(git(vault, 'ls-tree', '-r', '--name-only', '-z', 'HEAD')).not.toMatch(/secret|tenants/);
});

test('a vault repo that holds a private file already is not committed or pushed', async () => {
  const { syncVault } = await import('@/vault/handler.ts');
  const before = git(vault, 'rev-parse', 'HEAD');
  put(vault, 'ψ/tenants/relic/inbox/handoff/2026-12-03_ab.md', 'secret\n');
  put(repo, 'ψ/memory/learnings/2026-12-03_open.md', 'third\n');
  expect(() => syncVault({ repoRoot: repo })).toThrow('1 file(s) of a private space');
  expect(git(vault, 'rev-parse', 'HEAD')).toBe(before);
});
