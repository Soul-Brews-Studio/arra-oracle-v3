// Symlinks for the own-projects tests (#3388): a vault's ψ, or a directory inside it, that points into another project's vault.
import fs from 'fs';
import path from 'path';

/** Make `from` (relative to the indexer root) a symlink to `to` (relative to the root too). The root is ORACLE_REPO_ROOT, set by ingestKit(). */
export function linkInRoot(from: string, to: string) {
  const root = process.env.ORACLE_REPO_ROOT!;
  const link = path.join(root, from);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(path.join(root, to), link);
}

export const THEIRS = 'github.com/other/their-oracle/ψ/memory/learnings/theirs.md';
export const THEIR_NOTE = '# Theirs\n\nanother owner wrote this';
