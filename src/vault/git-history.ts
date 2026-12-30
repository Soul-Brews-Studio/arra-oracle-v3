/**
 * What a vault repo's git history holds. A sync or a pull replaces or removes a file only when its bytes can be got back:
 * from a commit, or from an equal file that stays. A note a tool wrote into the vault and nobody committed yet is the only copy.
 */
import type { Database } from 'bun:sqlite';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { privateFilesOf, type AskOptions, type Candidate } from './private-copies.ts';

const run = (cwd: string, args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf-8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] });
const hasCommit = (repo: string) => { try { run(repo, ['rev-parse', '-q', '--verify', 'HEAD^{commit}']); return true; } catch { return false; } };

export interface GitHistory { /** Is a file with exactly these bytes in a commit? */ holds(bytes: Uint8Array | string): boolean }

/** Read once, when first asked. A repo that cannot be read holds nothing. */
export function gitHistory(repo: string): GitHistory {
  let known: { format: string; ids: Set<string> } | null = null;
  const load = () => {
    try {
      if (!hasCommit(repo)) return { format: 'sha1', ids: new Set<string>() };
      const format = run(repo, ['rev-parse', '--show-object-format']).trim();
      return { format, ids: new Set(run(repo, ['rev-list', '--objects', '--no-object-names', '--all', 'HEAD']).split('\n')) };
    } catch { return { format: 'sha1', ids: new Set<string>() }; }
  };
  return {
    holds(content) {
      const bytes = typeof content === 'string' ? Buffer.from(content) : content;
      const { format, ids } = known ??= load();
      return ids.has(createHash(format).update(`blob ${bytes.length}\0`).update(bytes).digest('hex'));
    },
  };
}

/** When a commit first had exactly these bytes under this name, in ms. */
export function firstCommitOf(repo: string, relativePath: string): number | null {
  try {
    const blob = run(repo, ['hash-object', '--', relativePath]).trim();
    const times = run(repo, ['log', '--all', '--format=%ct', `--find-object=${blob}`, '--', relativePath]).split('\n').filter(Boolean).map(Number);
    return times.length ? Math.min(...times) * 1000 : null;
  } catch { return null; }
}

interface Blob { relativePath: string; blob: string; content?: string }
/** One of these is judged by its name alone: no note is this long. */
const MAX_BLOB = 16 * 1024 * 1024, BATCH = 64 * 1024 * 1024;

/** Every version of every file that waiting commits bring, with its text: one that a later commit took out again is pushed too. */
function waitingBlobs(repo: string): Blob[] {
  const named = run(repo, ['rev-list', '--objects', 'HEAD', '--not', '--remotes']).split('\n').flatMap((line) => { const at = line.indexOf(' '); return at > 0 && line.length > at + 1 ? [{ blob: line.slice(0, at), relativePath: line.slice(at + 1) }] : []; });
  if (!named.length) return [];
  const ask = (args: string[], ids: string[]) => execFileSync('git', ['cat-file', ...args], { cwd: repo, input: `${ids.join('\n')}\n`, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'ignore'] });
  const sizes = new Map(ask(['--batch-check'], named.map(({ blob }) => blob)).toString('utf-8').split('\n').map((line) => line.split(' ')).filter(([, type]) => type === 'blob').map(([id, , size]) => [id!, Number(size)]));
  const blobs: Blob[] = named.filter(({ blob }) => sizes.has(blob)), small = blobs.filter(({ blob }) => sizes.get(blob)! <= MAX_BLOB);
  while (small.length) {
    const part: Blob[] = [];
    for (let bytes = 0; small.length && bytes < BATCH;) { const next = small.shift()!; bytes += sizes.get(next.blob)!; part.push(next); }
    const out = ask(['--batch'], part.map(({ blob }) => blob));
    let at = 0;
    for (const item of part) { // `<id> blob <size>`, the bytes, a line end
      const start = out.indexOf(10, at) + 1, end = start + sizes.get(item.blob)!;
      item.content = out.toString('utf-8', start, end);
      at = end + 1;
    }
  }
  return blobs;
}

/** When a commit first had this very text, in ms. */
function firstCommitWith(repo: string, blob: string): number | null {
  const times = run(repo, ['log', '--all', '--format=%ct', `--find-object=${blob}`]).split('\n').filter(Boolean).map(Number);
  return times.length ? Math.min(...times) * 1000 : null;
}

/** A push sends every commit the remote does not have, also older ones. The private files those commits bring: by name, and by text. */
export function privateFilesToPush(sqlite: Database, repo: string, opts: AskOptions = {}): string[] {
  if (privateSpaces().size === 0 || !hasCommit(repo)) return [];
  const names = run(repo, ['log', '-z', '--name-only', '--format=', '--diff-filter=d', 'HEAD', '--not', '--remotes']).split('\0').map((name) => name.trim());
  const waiting: Array<Omit<Blob, 'blob'> & { blob?: string }> = [...[...new Set(names)].filter(Boolean).map((relativePath) => ({ relativePath })), ...waitingBlobs(repo)];
  const firstSeen = (file: Candidate) => { const { blob } = file as Blob; return blob ? firstCommitWith(repo, blob) : opts.firstSeen?.(file) ?? null; };
  return [...new Set([...privateFilesOf(sqlite, waiting, { ...opts, firstSeen }).keys()].map((file) => file.relativePath))].sort();
}
