/**
 * The note that `move-old-rows` is removing rows (#3436): written before the first removal and taken away after the last, so
 * that a run that was killed is said by the next one and by `status`. Counts and a time only: no id and no path.
 */
import fs from 'node:fs';
import path from 'node:path';
import { privateVectorRoot } from '@/vector/private-vector-space.ts';

const fileOf = (space: string) => path.join(path.dirname(privateVectorRoot(process.env)), 'private-vector-status', 'removal', `${space}.json`);

export function markRemoval(space: string, planned: number): void {
  const file = fileOf(space);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const fd = fs.openSync(file, 'w', 0o600);
  try {
    fs.writeFileSync(fd, JSON.stringify({ at: new Date().toISOString(), planned }));
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  const dir = fs.openSync(path.dirname(file), 'r');
  try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
}

export const removalDone = (space: string): void => fs.rmSync(fileOf(space), { force: true });

/** What to say of a removal that did not end, or null. A mark that cannot be read still says there was one. */
export function cutOffRemoval(space: string): string | null {
  let text: string;
  try { text = fs.readFileSync(fileOf(space), 'utf8'); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  let when = '';
  try { const { at, planned } = JSON.parse(text); when = ` (started ${String(at)}, ${Number(planned)} rows)`; } catch { /* said without them */ }
  return `an earlier removal stopped part way${when}: its side file is the only copy of the rows it removed; keep it, the undo needs it`;
}
