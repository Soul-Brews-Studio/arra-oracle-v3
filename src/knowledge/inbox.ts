import fs from 'node:fs';
import path from 'node:path';
import { relativeKnowledgePath } from './handoff.ts';
import { ownFolder, readOwnPage } from '@/server/readable-path.ts';

export type InboxFile = { filename: string; path: string; created: string; preview: string; type: string };

export function parsePageInt(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function createdFromFilename(file: string): string {
  const dateMatch = file.match(/^(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2})/);
  return dateMatch ? `${dateMatch[1]}T${dateMatch[2].replace('-', ':')}:00` : 'unknown';
}

function compareHandoffFiles(a: string, b: string): number {
  const ap = parts(a);
  const bp = parts(b);
  if (ap.stamp !== bp.stamp) return bp.stamp.localeCompare(ap.stamp);
  if (ap.suffix !== bp.suffix) return bp.suffix - ap.suffix;
  return b.localeCompare(a);
}

function parts(file: string): { stamp: string; suffix: number } {
  const match = file.match(/^(\d{4}-\d{2}-\d{2}_\d{2}-\d{2})_[\s\S]*?(?:-(\d+))?\.md$/);
  return { stamp: match?.[1] ?? '', suffix: Number(match?.[2] ?? 0) };
}

/** The pages of the hand-off folder. A link in it, or on the way to it below the ψ, is not a page of the folder: it is not opened (src/server/readable-path.ts). */
export function listHandoffFiles(handoffDir: string, repoRoot: string): InboxFile[] {
  if (!fs.existsSync(handoffDir) || !ownFolder(path.join(repoRoot, 'ψ'), handoffDir)) return [];
  let files: string[] = [];
  try {
    files = fs.readdirSync(handoffDir).filter((file) => file.endsWith('.md')).sort(compareHandoffFiles);
  } catch {
    return [];
  }

  const results: InboxFile[] = [];
  for (const file of files) {
    const filePath = path.join(handoffDir, file);
    const content = readOwnPage(filePath);
    if (content === null) continue;
    results.push({
      filename: file,
      path: relativeKnowledgePath(repoRoot, filePath),
      created: createdFromFilename(file),
      preview: content.substring(0, 500),
      type: 'handoff',
    });
  }
  return results;
}

/**
 * How many `.md` entries of the shared hand-off folder the list above leaves out because they are no pages of the folder: a link, a second name of another file, or
 * every entry when the folder is reached through a link below the ψ. Health says the number, so that an inbox that shows less also says why.
 */
export function handoffsNotListed(repoRoot: string): number {
  const dir = path.join(repoRoot, 'ψ', 'inbox', 'handoff');
  let names: string[] = [];
  try { names = fs.readdirSync(dir).filter((file) => file.endsWith('.md')); } catch { return 0; }
  if (!ownFolder(path.join(repoRoot, 'ψ'), dir)) return names.length;
  return names.filter((file) => { try { const at = fs.lstatSync(path.join(dir, file)); return at.isSymbolicLink() || (at.isFile() && at.nlink > 1); } catch { return false; } }).length;
}
