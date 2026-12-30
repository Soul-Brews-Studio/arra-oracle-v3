/** The index of before that `arra again --back` takes, and that `arra again --tidy` therefore keeps: one answer for both. */
import path from 'node:path';
import { integrityCheck } from '@/cli/data/copy-db.ts';
import { oldIndexes, WORDS, type OldIndex } from './old-indexes.ts';
import { troubleOf } from './trouble.ts';

/** SQLite reads all of it. A file that is no database any more is not sound; one that may not be read now is another matter, and is said. */
function isSound({ at }: OldIndex): boolean {
  try { return integrityCheck(path.join(at, WORDS)) === 'ok'; } catch (error) {
    if (troubleOf(error) === 'damaged') return false;
    throw error;
  }
}

/** The newest whole one, by its name and inside. */
export const soundIndex = (dataDir: string): OldIndex | undefined => oldIndexes(dataDir).reverse().find((one) => one.whole && isSound(one));
