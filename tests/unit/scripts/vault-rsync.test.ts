// scripts/vault-rsync.sh reads no database: it runs only when it is told that no space is private, and what it replaces is kept.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-vault-rsync-');
const vault = path.join(root, 'vault'), repo = path.join(root, 'github.com/acme/app');
const put = (base: string, rel: string, text: string) => { const file = path.join(base, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
put(repo, 'ψ/memory/a.md', 'the text of a, from the repo\n');
put(repo, 'ψ/tenants/cedar/b.md', 'the text of cedar\n');
put(vault, 'README.md', 'vault\n');
Bun.spawnSync(['git', 'init', '-q'], { cwd: vault });
const run = (env: Record<string, string>, ...args: string[]) => {
  const done = Bun.spawnSync(['bash', path.resolve(import.meta.dir, '../../../scripts/vault-rsync.sh'), ...args, repo], { env: { HOME: root, PATH: process.env.PATH!, ORACLE_VAULT_PATH: vault, ...env } });
  return { code: done.exitCode, out: done.stdout.toString() + done.stderr.toString() };
};
const files = (dir = vault): string[] => (fs.readdirSync(dir, { recursive: true }) as string[]).filter((name) => name.endsWith('.md'));
const texts = () => files().map((name) => fs.readFileSync(path.join(vault, name), 'utf-8'));

test('private spaces named, or the setting missing: refused, nothing copied', () => {
  expect(run({ ORACLE_PRIVATE_SPACES: 'relic' })).toMatchObject({ code: 1, out: expect.stringContaining('oracle-vault sync') });
  expect(run({})).toMatchObject({ code: 1, out: expect.stringContaining('is not set in this shell') });
  expect(files()).toEqual(['README.md']);
});

test('none private: the notes are copied, no space folder is, and a replaced vault file is kept', () => {
  expect(run({ ORACLE_PRIVATE_SPACES: '' }).code).toBe(0);
  expect(texts()).toContain('the text of a, from the repo\n');
  expect(texts()).not.toContain('the text of cedar\n');
  const copy = files().find((name) => name.endsWith('a.md'))!;
  put(vault, copy, 'an edit in the vault nobody committed\n');
  put(vault, path.join(path.dirname(copy), 'only.md'), 'only in the vault\n');
  expect(run({ ORACLE_PRIVATE_SPACES: '' }).code).toBe(0);
  expect(texts()).toEqual(expect.arrayContaining(['the text of a, from the repo\n', 'an edit in the vault nobody committed\n', 'only in the vault\n']));
  expect(Bun.spawnSync(['git', 'status', '--porcelain', '-uall'], { cwd: vault }).stdout.toString()).not.toContain('rsync-replaced');
});

test.each(['a repo', 'the vault', 'a project in the vault'])('a private folder in %s: blocked whatever the setting says, nothing changes, also with --commit', (where) => {
  const home = where === 'a repo' ? repo : where === 'the vault' ? vault : path.join(vault, 'github.com/acme/other');
  put(home, 'ψ/tenants/relic/.gitignore', '*\n');
  put(repo, 'ψ/memory/late.md', 'late\n');
  const before = files(), staged = () => Bun.spawnSync(['git', 'status', '--porcelain', '-uall'], { cwd: vault }).stdout.toString();
  const was = staged();
  for (const args of [[], ['--commit'], ['--dry-run']]) {
    const done = run({ ORACLE_PRIVATE_SPACES: '' }, ...args);
    expect(done.code).toBe(1);
    expect(done.out).toContain(`${home}/ψ`);
    expect(done.out).toContain('git history');
  }
  expect(files()).toEqual(before);
  expect(staged()).toBe(was);
  fs.unlinkSync(path.join(home, 'ψ/tenants/relic/.gitignore'));
});
