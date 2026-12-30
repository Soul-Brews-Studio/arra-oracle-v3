/** Which of these paths verify may not name to the caller: another space's file, by its folder, its row, its trace or its project. */
import type { Database } from 'bun:sqlite';
import { privateOwnersOf } from '../middleware/private-ground.ts';
import { hiddenFiles } from '../vault/space-files.ts';

export function hiddenPaths(sqlite: Database, files: Iterable<string>, space: string | undefined, root?: string): Set<string> {
  const all = [...files];
  const hidden = hiddenFiles(sqlite, all, space, root);
  const me = space?.toLowerCase();
  for (const file of all) {
    if (privateOwnersOf(file).some((owner) => owner !== me)) hidden.add(file);
  }
  return hidden;
}
