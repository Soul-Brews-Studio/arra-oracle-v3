/** Which writes of a learning put it where paired oracles read it (src/tiers/sharing.ts). */
import { REPO_ROOT } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { fileHead } from '@/tiers/resolve-all.ts';
import { landsIn, moreReaders, moveShares, newNoteShares, usualLearning } from '@/tiers/sharing.ts';

const rootOf = () => process.env.ORACLE_REPO_ROOT || REPO_ROOT;

/** A new learning with the file text it gets. A row that is there already on a file that is gone would take the new file's tier. */
export function createShares(sourceFile: string, text: string): boolean {
  const note = { sourceFile, type: 'learning', text, root: rootOf() };
  return newNoteShares(sqlite, { ...note, usual: usualLearning(sourceFile) }) || moveShares(sqlite, sourceFile, landsIn(sqlite, note));
}

/** `nextFile`: the file the learning is pointed at from now on. It brings its own tier; a tier that is named is written into it, for every note on it. */
export function updateShares(existing: { sourceFile: string; tier: string | null; type: string }, nextFile: string | undefined, tier: string | undefined): boolean {
  if (nextFile === undefined) return !!tier && moveShares(sqlite, existing.sourceFile, tier);
  const lands = landsIn(sqlite, { sourceFile: nextFile, type: existing.type, text: fileHead(rootOf(), nextFile), root: rootOf() });
  return tier ? moveShares(sqlite, nextFile, tier, [existing.tier, lands]) : moreReaders(sqlite, existing.tier, lands);
}
