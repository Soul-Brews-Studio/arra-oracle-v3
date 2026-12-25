// A made-up git vault with a remote, and repos that sync into it, on the space-notes box. Two spaces are private: 'relic' and
// 'cove'. Every private text and name holds a word from SECRET, so one search tells whether something went out.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, root, seed } from '@tests/_support/note-writers-kit.ts';
import { longText } from '@tests/_support/space-notes-kit.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic,cove';
export const SECRET = /hushrelic|hushcove/;
export const ghq = process.env.GHQ_ROOT!;
export const projectDir = (name: string) => path.join(ghq, 'github.com/acme', name);
export const vault = projectDir('vault');
export const bare = path.join(root, 'vault.git');
export const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd, encoding: 'utf-8', stdio: 'pipe', maxBuffer: 1 << 28 });
export const put = (base: string, rel: string, text: string): string => {
  const file = path.join(base, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
export const has = (base: string, rel: string) => fs.existsSync(path.join(base, rel));
export const textAt = (base: string, rel: string) => fs.readFileSync(path.join(base, rel), 'utf-8');

export function makeRepo(name: string): string {
  const dir = projectDir(name);
  fs.mkdirSync(path.join(dir, 'ψ/memory/learnings'), { recursive: true });
  git(dir, 'init', '-q'); git(dir, 'config', 'user.email', 't@example.com'); git(dir, 'config', 'user.name', 't');
  return dir;
}
export function makeVault(): void {
  makeRepo('vault');
  put(vault, 'README.md', 'the vault\n');
  git(vault, 'add', '.'); git(vault, 'commit', '-q', '-m', 'base');
  git(root, 'init', '-q', '--bare', bare); git(vault, 'remote', 'add', 'origin', bare); git(vault, 'push', '-q', '-u', 'origin', 'HEAD');
  dbMod.setSetting('vault_repo', 'acme/vault');
}

export const TEXTS: Record<string, (word: string) => string> = { short: (word) => `the ${word} note\n`, long: longText };
/** A private space's files as an older build left them (a note with a row, a trace's file) and as this one writes them. */
export function privateFiles(repo: string, space: 'relic' | 'cove', text = TEXTS.short!): string[] {
  const word = `hush${space}`;
  const files = {
    row: `ψ/memory/learnings/2026-12-01_${word}-row.md`, trace: `ψ/memory/learnings/2026-12-01_trace-${word}.md`,
    own: `ψ/tenants/${space}/memory/learnings/2026-12-02_ab12cd34.md`, handoff: `ψ/tenants/${space}/inbox/handoff/2026-12-02_ef56ab78.md`,
  };
  for (const [kind, file] of Object.entries(files)) put(repo, file, text(`${word} ${kind}`));
  put(repo, `ψ/tenants/${space}/.gitignore`, '*\n');
  const id = `learning_2026-12-01_${word}-row`;
  if (!dbMod.sqlite.query('SELECT 1 FROM oracle_documents WHERE id = ?').get(id)) {
    seed({ id, sourceFile: files.row, createdBy: 'oracle_learn', content: text(`${word} row`) });
    dbMod.sqlite.query('UPDATE oracle_documents SET tenant_id = ? WHERE id = ?').run(space, id);
    dbMod.db.insert(dbMod.traceLog).values({ traceId: `t-${space}`, tenantId: space, query: 'q', foundLearnings: JSON.stringify([files.trace]), createdAt: 1, updatedAt: 1 }).run();
  }
  return Object.values(files);
}
/** What the move command leaves behind for a file it took out of the shared folder: the journal line, and rows that name the new place. */
export function movedAway(repo: string, space: string, from: string): string {
  const to = `ψ/tenants/${space}/memory/learnings/2026-12-01_${createHash('sha256').update(from).digest('hex').slice(0, 12)}.md`;
  const bytes = fs.readFileSync(path.join(repo, from));
  put(repo, to, bytes.toString());
  fs.appendFileSync(path.join(repo, `ψ/tenants/${space}/.moved-files.jsonl`), `${JSON.stringify({ from, to, sha256: createHash('sha256').update(bytes).digest('hex') })}\n`);
  fs.unlinkSync(path.join(repo, from));
  dbMod.sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE source_file = ?').run(to, from);
  dbMod.sqlite.query('UPDATE trace_log SET found_learnings = replace(found_learnings, ?, ?)').run(from, to);
  return to;
}

/** Path and sha256 of every file under the folders, `.git` left out and links not followed. */
export function filesIn(...dirs: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== '.git') walk(full); }
      else if (entry.isFile()) out.set(full, createHash('sha256').update(fs.readFileSync(full)).digest('hex'));
    }
  };
  for (const dir of dirs) walk(dir);
  return out;
}
/** Everything the remote has, in every commit: names, texts, messages. */
export const pushed = () => git(bare, 'log', '--all', '-p', '--text', '--format=%B', '--name-only') + git(bare, 'log', '--all', '-p', '--text', '--format=%B');
export const headFiles = () => git(vault, 'ls-tree', '-r', '--name-only', 'HEAD');
