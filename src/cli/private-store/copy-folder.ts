/** Copying a store's folder (#3436): real files and folders only, closed to other users, each file named by its sha256. */
import fs from 'node:fs';
import path from 'node:path';
import { sha256File } from '../data/manifest.ts';
import { Refused } from './context.ts';

/** Not part of a store's content: the lock, and a record that was being written. */
const SKIP = (name: string) => name === 'change.lock' || name.startsWith('change.lock-') || name.endsWith('.new');

/** Relative path to sha256, of every file below `dir`. A link or anything else that is no file or folder refuses. */
export function hashFolder(dir: string, skip = SKIP): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (relative: string) => {
    for (const name of fs.readdirSync(path.join(dir, relative)).sort()) {
      const rel = relative ? `${relative}/${name}` : name;
      if (!relative && skip(name)) continue;
      const stat = fs.lstatSync(path.join(dir, rel));
      if (stat.isDirectory()) walk(rel);
      else if (stat.isFile()) out[rel] = sha256File(path.join(dir, rel));
      else throw new Refused('the folder holds something that is no file and no folder');
    }
  };
  walk('');
  return out;
}

/** Copies the listed files into `to`, which must not exist yet. */
export function copyFiles(from: string, to: string, files: string[]): void {
  fs.mkdirSync(to, { mode: 0o700 });
  for (const rel of files) {
    const target = path.join(to, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.copyFileSync(path.join(from, rel), target, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(target, 0o600);
    const fd = fs.openSync(target, 'r');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  }
}

export const sameHashes = (a: Record<string, string>, b: Record<string, string>): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([file, hash]) => Object.hasOwn(b, file) && b[file] === hash);
