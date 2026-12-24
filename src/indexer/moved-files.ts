/**
 * What `notes move-private-files` took out of the shared folders before. An old copy can come back: from a vault repo, a
 * backup, another checkout. No row and no trace names it under its old name any more; the move's journal in the space's own
 * folder does (src/cli/notes/journal.ts writes it).
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { privateSpaces } from '../middleware/private-spaces.ts';

export const MOVE_JOURNAL = '.moved-files.jsonl';
export interface Moved { /** Old names under the notes root. */ names: Set<string>; /** sha256 of each file as it was. */ bytes: Set<string> }

/**
 * The entries of a journal. A run that is killed in the middle of a line leaves half of one, and an older build wrote its next
 * entry right behind it: that one is read all the same. `unread`: lines with something that is not a whole entry.
 */
export function journalEntries(text: string): { entries: Array<Record<string, unknown>>; unread: number } {
  const entries: Array<Record<string, unknown>> = [];
  let unread = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    for (let at = 0, first = true; at >= 0; at = line.indexOf('{"', at + 1), first = false) {
      try { entries.push(JSON.parse(line.slice(at)) as Record<string, unknown>); if (!first) unread += 1; break; } catch { if (line.indexOf('{"', at + 1) < 0) unread += 1; }
    }
  }
  return { entries, unread };
}

/** Every file that was moved to a private space other than `me`. */
export function movedToOthers(root: string, me: string): Moved {
  const names = new Set<string>(), bytes = new Set<string>();
  for (const space of privateSpaces()) {
    if (space === me) continue;
    let text: string;
    try { text = fs.readFileSync(path.join(root, 'ψ', 'tenants', space, MOVE_JOURNAL), 'utf-8'); } catch { continue; } // nothing was moved
    for (const { from, sha256, base } of journalEntries(text).entries) {
      if (typeof from === 'string' && base === undefined) names.add(from); // with a base the name is one in a vault repo
      if (typeof sha256 === 'string') bytes.add(sha256);
    }
  }
  return { names, bytes };
}

/** The file has the bytes of a moved one, whatever its name. A `project:` line that a vault sync added does not count. */
export function isMovedCopy(file: string, { bytes }: Moved): boolean {
  if (bytes.size === 0) return false;
  let content: string;
  try { content = fs.readFileSync(file, 'utf-8'); } catch { return false; }
  const bare = content.replace(/^---\r?\nproject: [^\r\n]*\r?\n---\r?\n(?:\r?\n)?/, '').replace(/^(---\r?\n[\s\S]*?)\r?\nproject: [^\r\n]*(\r?\n---)/, '$1$2');
  return [content, bare].some((text) => bytes.has(createHash('sha256').update(text).digest('hex')));
}
