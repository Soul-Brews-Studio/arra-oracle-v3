/** Is it a full disk? The system says it in one way, the index and the store of the vectors in others, and each may have wrapped it in an error of its own. */
import fs from 'node:fs';
import { ORACLE_DATA_DIR } from '@/config.ts';

/** On a disk with nothing left the index cannot even be opened: it needs a small file beside it. */
function nothingLeft(): boolean {
  try { const { bavail, bsize } = fs.statfsSync(ORACLE_DATA_DIR); return bavail * bsize < 1024 * 1024; } catch { return false; }
}

export function noRoom(error: unknown): boolean {
  for (let one = error as (NodeJS.ErrnoException & { cause?: unknown }) | undefined; one; one = one.cause as typeof one) {
    const said = one.message ?? '';
    if (/^(?:ENOSPC|EDQUOT|SQLITE_FULL)$/.test(one.code ?? '') || /no space left|disk is full/i.test(said)) return true;
    if (/unable to open database file/.test(said) && nothingLeft()) return true;
  }
  return false;
}
