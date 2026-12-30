/**
 * A note that is shared into a vault gets a name of its own. A link that lies under the day's name is not the vault's page:
 * what it leads to is not read to see whether the note is "there already", and nothing is written through it.
 * Real git, a made-up vault, made-up text.
 */
import { beforeAll, expect, test } from 'bun:test';
import fs from 'fs';
import path from 'path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = fs.realpathSync(tempDir('share-link-'));
const vaultDir = path.join(root, 'vault'), elsewhere = path.join(root, 'elsewhere');
const shared = path.join(vaultDir, 'ψ', 'memory', 'shared');
const day = new Date(2026, 4, 17, 12);
const note = (body: string) => `---\ntitle: "x"\n---\n${body}\n`;
let vault: typeof import('@/arra/vault.ts');

beforeAll(async () => {
  fs.mkdirSync(shared, { recursive: true });
  fs.mkdirSync(elsewhere);
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.email', 't@example.com'], ['config', 'user.name', 't'], ['commit', '-q', '--allow-empty', '-m', 'init']]) {
    const p = Bun.spawnSync(['git', ...args], { cwd: vaultDir, stderr: 'pipe' });
    if (p.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${p.stderr}`);
  }
  process.env.ORACLE_DATA_DIR = path.join(root, 'data');
  process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
  fs.mkdirSync(path.join(root, 'data'));
  vault = await import('@/arra/vault.ts');
});

test('a link under the day\'s name that leads to the same words elsewhere: the note is written as a page of its own', () => {
  fs.writeFileSync(path.join(elsewhere, 'kept.md'), note('quillwort stays elsewhere'));
  fs.symlinkSync(path.join(elsewhere, 'kept.md'), path.join(shared, '2026-05-17_quillwort.md'));
  const result = vault.commitNote({ name: 'v', path: vaultDir }, 'quillwort', note('quillwort stays elsewhere'), 'node', day);
  expect([result.created, result.rel]).toEqual([true, 'ψ/memory/shared/2026-05-17_quillwort-2.md']);
  expect(fs.lstatSync(path.join(vaultDir, result.rel)).isFile()).toBe(true);
  expect(fs.readFileSync(path.join(elsewhere, 'kept.md'), 'utf-8')).toBe(note('quillwort stays elsewhere'));
});

test('a link under the day\'s name that leads nowhere: nothing is written through it', () => {
  fs.symlinkSync(path.join(elsewhere, 'not-there.md'), path.join(shared, '2026-05-17_marlstone.md'));
  const result = vault.commitNote({ name: 'v', path: vaultDir }, 'marlstone', note('marlstone is new'), 'node', day);
  expect([result.created, result.rel]).toEqual([true, 'ψ/memory/shared/2026-05-17_marlstone-2.md']);
  expect(fs.existsSync(path.join(elsewhere, 'not-there.md'))).toBe(false);
});

test('a page of the vault with the same words is still "there already", and other words get the next name', () => {
  const first = vault.commitNote({ name: 'v', path: vaultDir }, 'fernbank', note('fernbank once'), 'node', day);
  const again = vault.commitNote({ name: 'v', path: vaultDir }, 'fernbank', note('fernbank once'), 'node', day);
  const other = vault.commitNote({ name: 'v', path: vaultDir }, 'fernbank', note('fernbank twice'), 'node', day);
  expect([first.created, again.created, again.rel, other.created, other.rel]).toEqual([true, false, first.rel, true, 'ψ/memory/shared/2026-05-17_fernbank-2.md']);
});
