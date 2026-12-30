import fs from 'node:fs';
import path from 'node:path';
import { relativeSourcePath } from './paths.ts';

export interface FileInfo {
  relativePath: string;
  mtimeMs: number;
}

export function walkMarkdownFiles(dir: string, baseDir: string): FileInfo[] {
  const files: FileInfo[] = [];
  if (!fs.existsSync(dir)) return files;

  let items: string[] = [];
  try {
    items = fs.readdirSync(dir);
  } catch {
    return files;
  }

  for (const item of items) {
    const fullPath = path.join(dir, item);
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(fullPath);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      files.push(...walkMarkdownFiles(fullPath, baseDir));
    } else if (stat.isFile() && item.endsWith('.md')) {
      const relativePath = relativeSourcePath(baseDir, fullPath);
      if (relativePath) files.push({ relativePath, mtimeMs: stat.mtimeMs });
    }
  }
  return files;
}

/**
 * True when `file` lies in one of the walked folders and is no longer there. False for a path in no walked folder, in a walked folder
 * that is not there itself, below a link (the walk does not follow it), or that cannot be looked up.
 */
export function fileIsGone(file: string, walked: readonly string[]): boolean {
  const dir = walked.find((root) => file.startsWith(root + path.sep));
  if (!dir || !file.endsWith('.md')) return false;
  try { fs.readdirSync(dir); } catch { return false; }
  let current = dir;
  for (const part of path.relative(dir, file).split(path.sep)) {
    current = path.join(current, part);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) return false;
    } catch (error) {
      return ['ENOENT', 'ENOTDIR'].includes((error as { code?: string }).code ?? '');
    }
  }
  return false;
}
