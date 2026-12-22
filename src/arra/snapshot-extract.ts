/**
 * Unpacking a snapshot archive: the archive and its manifest come from outside (a folder, a hub), so they only
 * get to name the vector parts this node itself creates, and nothing else in the archive is ever applied.
 */
import fs from 'fs';
import path from 'path';

/** The only things a snapshot carries and a pull may restore. */
export const VECTOR_PARTS: readonly string[] = ['lancedb', 'vectors.db'];

function tar(args: string[], cwd: string): string {
  const proc = Bun.spawnSync(['tar', ...args], { cwd, stdout: 'pipe', stderr: 'pipe', timeout: 30 * 60_000 });
  if (proc.exitCode !== 0) throw new Error(`tar ${args[0]} failed: ${proc.stderr.toString().trim()}`);
  return proc.stdout.toString();
}

/** manifest.parts: a non-empty list of distinct vector parts. Anything else refuses the pull before a file moves. */
export function vettedParts(parts: unknown): string[] {
  if (!Array.isArray(parts) || parts.length === 0 || parts.some((p) => typeof p !== 'string' || !VECTOR_PARTS.includes(p)) || new Set(parts).size !== parts.length) {
    throw new Error(`snapshot refused: its manifest may only list vector parts (${VECTOR_PARTS.join(', ')})`);
  }
  return parts as string[];
}

const clean = (name: string) => name.replace(/^(\.\/)+/, '').replace(/\/+$/, '');

/** List the archive and refuse a member that is absolute, climbs with .., is not a plain file or folder, or is not manifest.json / a vector part. */
export function vetArchive(archive: string): string[] {
  const names = tar(['--zstd', '-tf', archive], path.dirname(archive)).split('\n').filter(Boolean);
  const rows = tar(['--zstd', '-tvf', archive], path.dirname(archive)).split('\n').filter(Boolean);
  if (names.length !== rows.length) throw new Error('snapshot refused: archive member names are not plain');
  rows.forEach((row) => {
    if (!'-d'.includes(row[0]!)) throw new Error('snapshot refused: archive holds a link or special file');
  });
  for (const raw of names) {
    const name = clean(raw);
    const segments = name.split('/');
    if (!name || raw.includes('\0') || path.isAbsolute(raw) || segments.includes('..') || segments.includes('.')) throw new Error(`snapshot refused: archive member "${raw}" leaves the snapshot`);
    if (name !== 'manifest.json' && !VECTOR_PARTS.includes(segments[0]!)) throw new Error(`snapshot refused: archive member "${raw}" is not a vector part`);
  }
  return names;
}

/** Extract the vetted parts into a fresh folder inside `dir` (same filesystem, so a rename moves them in). Walks the result for links. */
export function extractParts(archive: string, dir: string, parts: string[]): string {
  const stage = fs.mkdtempSync(path.join(dir, '.pull-'));
  try {
    tar(['--zstd', '-xf', archive, '--', ...parts], stage);
    const walk = (p: string) => {
      const st = fs.lstatSync(p);
      if (st.isDirectory()) fs.readdirSync(p).forEach((f) => walk(path.join(p, f)));
      else if (!st.isFile() || st.nlink > 1) throw new Error('snapshot refused: archive holds a link or special file');
    };
    parts.forEach((p) => walk(path.join(stage, p)));
    return stage;
  } catch (error) {
    fs.rmSync(stage, { recursive: true, force: true });
    throw error;
  }
}
