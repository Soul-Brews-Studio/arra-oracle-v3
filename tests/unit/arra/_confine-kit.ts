// A throwaway node: a data dir with a state file, a connected vault (a git repo), and a psi note outside the data dir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SECRET = 'STATE-FILE-CONTENT-DO-NOT-SERVE';
const git = (cwd: string, ...args: string[]) => Bun.spawnSync(['git', ...args], { cwd, stdout: 'pipe', stderr: 'pipe' });

export async function makeNode() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'arra-confine-')));
  const vault = path.join(root, 'vault'), node = path.join(root, 'node'), notes = path.join(root, 'notes');
  for (const d of [vault, node, path.join(notes, 'ψ/memory')]) fs.mkdirSync(d, { recursive: true });
  git(vault, 'init', '-q', '-b', 'main'); git(vault, 'config', 'user.email', 't@example.com'); git(vault, 'config', 'user.name', 't');
  fs.writeFileSync(path.join(vault, 'a.md'), '# a\n'); git(vault, 'add', '.'); git(vault, 'commit', '-q', '-m', 'one');
  const { initArra } = await import('@/arra/init.ts');
  initArra({ dir: node, vaults: [{ name: 'org', path: vault }] });
  const data = path.join(node, '.arra');
  process.env.ORACLE_DATA_DIR = data;
  process.env.ORACLE_DB_PATH = path.join(data, 'oracle.db');
  process.env.ORACLE_EMBEDDER = 'none';
  const state = (rel: string, text = SECRET) => { const f = path.join(data, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  const note = path.join(notes, 'ψ/memory/ok.md');
  fs.writeFileSync(note, 'a real note body');
  return { root, vault, data, note, state, notes };
}

/** Everything the vault repo now holds, as one string: a leak would show here. */
export const vaultText = (vault: string): string =>
  Bun.spawnSync(['git', 'log', '-p', '--all'], { cwd: vault, stdout: 'pipe' }).stdout.toString();
